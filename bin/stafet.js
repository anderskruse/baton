#!/usr/bin/env node
import { start } from '../src/server.ts';

if (process.argv.length > 2) console.error('stafet has one command: `stafet` opens the web app. Agents use the stafet skill for everything else.');
else await start();
