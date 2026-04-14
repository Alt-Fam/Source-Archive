const { spawn } = require('node:child_process');
const path = require('node:path');

const electronBinary = path.join(__dirname, '..', 'node_modules', 'electron', 'dist', 'electron.exe');
const projectRoot = path.join(__dirname, '..');

const childEnv = { ...process.env };
delete childEnv.ELECTRON_RUN_AS_NODE;

const child = spawn(electronBinary, ['.'], {
  cwd: projectRoot,
  env: childEnv,
  stdio: 'inherit'
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exit(code ?? 0);
});
