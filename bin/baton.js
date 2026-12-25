#!/usr/bin/env node
import { start } from '../src/server.ts';

if (process.argv.length > 2) console.error('baton has one command: `baton` opens the web app. Agents use the baton skill for everything else.');
else await start();
