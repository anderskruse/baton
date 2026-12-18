// Just enough of shell syntax to tell which programs a Bash command runs, so a
// hook can spot `git commit` without being fooled by the same words inside
// quotes, heredoc bodies or comments. Not a full parser: it errs towards
// missing an unusual commit over flagging text that only mentions one.

/**
 * Split a command line into simple commands, each a list of words with quotes
 * removed. Breaks at ; & | ( ) ` $( and newlines; skips heredoc bodies and
 * comments. Quoted text stays inside one word, so it can't start a command.
 */
export function simpleCommands(src: string): string[][] {
  const commands: string[][] = [];
  let words: string[] = [];
  let word = '';
  let inWord = false;
  const heredocs: { delim: string; strip: boolean }[] = [];

  const endWord = () => {
    if (inWord) words.push(word);
    word = '';
    inWord = false;
  };
  const endCommand = () => {
    endWord();
    if (words.length) commands.push(words);
    words = [];
  };

  let i = 0;
  /** Read one word (for a heredoc delimiter): unquoted, quoted or mixed. */
  const readDelimiter = (): string => {
    while (src[i] === ' ' || src[i] === '\t') i++;
    let d = '';
    while (i < src.length && !/[\s;&|()<>]/.test(src[i])) {
      const c = src[i];
      if (c === "'" || c === '"') {
        const end = src.indexOf(c, i + 1);
        d += src.slice(i + 1, end === -1 ? src.length : end);
        i = end === -1 ? src.length : end + 1;
      } else if (c === '\\') {
        d += src[i + 1] ?? '';
        i += 2;
      } else {
        d += c;
        i++;
      }
    }
    return d;
  };
  /** After a newline: skip the bodies of the heredocs opened on that line. */
  const skipHeredocBodies = () => {
    for (const h of heredocs.splice(0)) {
      while (i < src.length) {
        const nl = src.indexOf('\n', i);
        const line = src.slice(i, nl === -1 ? src.length : nl);
        i = nl === -1 ? src.length : nl + 1;
        if ((h.strip ? line.replace(/^\t+/, '') : line) === h.delim) break;
      }
    }
  };

  while (i < src.length) {
    const c = src[i];
    if (c === '\\') {
      if (src[i + 1] === '\n') i += 2; // line continuation
      else {
        word += src[i + 1] ?? '';
        inWord = true;
        i += 2;
      }
    } else if (c === "'") {
      const end = src.indexOf("'", i + 1);
      word += src.slice(i + 1, end === -1 ? src.length : end);
      inWord = true;
      i = end === -1 ? src.length : end + 1;
    } else if (c === '"') {
      i++;
      while (i < src.length && src[i] !== '"') {
        if (src[i] === '\\' && i + 1 < src.length) i++;
        word += src[i++];
      }
      inWord = true;
      i++;
    } else if (c === '#' && !inWord) {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (c === '\n') {
      endCommand();
      i++;
      skipHeredocBodies();
    } else if (c === ' ' || c === '\t') {
      endWord();
      i++;
    } else if (c === '<' && src[i + 1] === '<' && src[i + 2] !== '<') {
      endWord();
      i += 2;
      const strip = src[i] === '-';
      if (strip) i++;
      const delim = readDelimiter();
      if (delim) heredocs.push({ delim, strip });
    } else if (c === '$' && src[i + 1] === '(') {
      endCommand();
      i += 2;
    } else if (';&|()`'.includes(c)) {
      endCommand();
      i++;
    } else {
      word += c;
      inWord = true;
      i++;
    }
  }
  endCommand();
  return commands;
}

/** Words that can come before the program a simple command runs. */
const PREFIX_WORDS = new Set(['!', '{', 'then', 'do', 'else', 'if', 'elif', 'while', 'until', 'time', 'command', 'builtin', 'exec', 'nohup', 'env', 'sudo']);
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
/** git options that take the next word as their value. */
const GIT_VALUE_OPTIONS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--super-prefix', '--config-env', '--exec-path', '--list-cmds']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);

const program = (w: string) => w.slice(w.lastIndexOf('/') + 1);

/** The git subcommand a simple command runs (`commit` for `git -C x commit -m y`), or null. */
function gitSubcommand(words: string[]): string | null {
  let i = 0;
  while (i < words.length && (PREFIX_WORDS.has(words[i]) || ASSIGNMENT.test(words[i]))) i++;
  if (program(words[i] ?? '') !== 'git') return null;
  i++;
  while (i < words.length && words[i].startsWith('-')) i += GIT_VALUE_OPTIONS.has(words[i]) ? 2 : 1;
  return words[i] ?? null;
}

/**
 * Does this Bash command run `git commit`? Also finds it after && or ;, in a
 * subshell or $( ), behind `VAR=x` or `env`, and inside `bash -c "…"`; not in
 * quoted text, heredoc bodies or comments.
 */
export function runsGitCommit(command: string, depth = 0): boolean {
  for (const words of simpleCommands(command)) {
    if (gitSubcommand(words) === 'commit') return true;
    // bash -c "git commit …": the script is one quoted word; look inside it.
    let i = 0;
    while (i < words.length && (PREFIX_WORDS.has(words[i]) || ASSIGNMENT.test(words[i]))) i++;
    if (depth < 2 && SHELLS.has(program(words[i] ?? ''))) {
      const c = words.findIndex((w, j) => j > i && /^-[a-z]*c[a-z]*$/.test(w));
      if (c !== -1 && words[c + 1] && runsGitCommit(words[c + 1], depth + 1)) return true;
    }
  }
  return false;
}
