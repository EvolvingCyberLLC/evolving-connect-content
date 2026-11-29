#!/usr/bin/env node
import { run } from './cli.js';

run(process.argv.slice(2), {
  log: (message) => console.log(message),
  error: (message) => console.error(message),
  env: process.env,
  cwd: process.cwd(),
}).then((code) => {
  process.exitCode = code;
});
