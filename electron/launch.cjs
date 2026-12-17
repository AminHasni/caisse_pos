'use strict';

const { spawn } = require('child_process');
const path = require('path');

const electronBinary = require('electron');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const appRoot = path.resolve(__dirname, '..');
const args = ['.', ...process.argv.slice(2)];

const child = spawn(electronBinary, args, {
  cwd: appRoot,
  env,
  stdio: 'inherit',
  windowsHide: false,
});

child.on('error', (err) => {
  console.error('[Electron Launch Error]', err);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
