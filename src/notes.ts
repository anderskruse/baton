// The file formats: what the skill writes and the UI shows. No Node imports, so the web app can share the types.
import YAML from 'yaml';

export interface Handoff {
  file: string;
  date: string;
  agent: string;
  person: string;
  branch: string;
  task: string;
  status: string;
  next: string;
  openAssumptions: number;
  body: string;
}
export interface Decision { file: string; id: string; title: string; status: string; date: string; body: string }
export interface Task { file: string; id: string; title: string; status: string; labels: string[]; body: string }

export interface Commit { sha: string; date: string; author: string; subject: string }

export interface Project {
  id: string;
  name: string;
  summary: string;
  path: string;
  branch: string;
  lastCommit: Commit | null;
  uncommitted: number;
  ahead: number;
  behind: number;
  /** none: no .project folder yet. outdated: skill, hook or AGENTS.md section differs from this stafet. */
  setup: 'none' | 'outdated' | 'ok';
  /** The handoff to continue from on this branch, without its body. */
  handoff: Omit<Handoff, 'body'> | null;
  /** Commits that changed code after the last committed handoff. */
  unhandled: Commit[];
}
export interface ProjectDetail extends Project {
  handoffs: Handoff[];
  decisions: Decision[];
  tasks: Task[];
  taskStatuses: string[];
}

const FRONT_MATTER = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/;
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));

export function parseYaml(text: string): Record<string, unknown> {
  try {
    const data = YAML.parse(text);
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}

function split(text: string) {
  const src = text.replace(/\r\n?/g, '\n');
  const m = FRONT_MATTER.exec(src);
  return m ? { data: parseYaml(m[1]), body: src.slice(m[0].length).trim() } : { data: {}, body: src.trim() };
}

/** The text under "## name", up to the next heading of that level. */
export function section(body: string, name: string): string {
  const part = body.split(/^## +/m).find((p) => p.split('\n', 1)[0].trim() === name);
  return part ? part.slice(part.indexOf('\n') + 1).trim() : '';
}

export function parseHandoff(file: string, text: string): Handoff {
  const { data, body } = split(text);
  const stamp = /^(\d{4}-\d\d-\d\d)-(\d\d)(\d\d)/.exec(file);
  const next = section(body, 'Next').split('\n', 1)[0].replace(/^[-*] +(\[.\] +)?/, '');
  return {
    file,
    date: str(data.date) || (stamp ? `${stamp[1]}T${stamp[2]}:${stamp[3]}` : ''),
    agent: str(data.agent),
    person: str(data.person),
    branch: str(data.branch),
    task: str(data.task),
    status: str(data.status),
    next: /^none\.?$/i.test(next) ? '' : next,
    openAssumptions: (section(body, 'Assumptions').match(/^[-*] \[ \]/gm) ?? []).length,
    body,
  };
}

export function parseDecision(file: string, text: string): Decision {
  const { data, body } = split(text);
  const heading = /^# +(.+)$/m.exec(body);
  return {
    file,
    id: file.slice(0, 4),
    title: heading?.[1] ?? file.replace(/\.md$/, ''),
    status: str(data.status) || 'proposed',
    date: str(data.date),
    body: heading ? body.replace(heading[0], '').trim() : body,
  };
}

export function parseTask(file: string, text: string): Task {
  const { data, body } = split(text);
  const labels = Array.isArray(data.labels) ? data.labels.map(str) : [];
  return {
    file,
    id: str(data.id),
    title: str(data.title) || file,
    status: str(data.status),
    labels,
    body: body.replace(/<!--[\s\S]*?-->\n?/g, '').trim(),
  };
}

/** Change `status` in the front matter and leave everything else as it is. */
export function withStatus(text: string, status: string): string {
  const m = FRONT_MATTER.exec(text);
  if (!m) throw new Error('This file has no front matter');
  const line = `status: ${YAML.stringify(status).trim()}`;
  const yaml = /^status:.*$/m.test(m[1]) ? m[1].replace(/^status:.*$/m, () => line) : `${line}\n${m[1]}`;
  return text.replace(m[1], () => yaml);
}
