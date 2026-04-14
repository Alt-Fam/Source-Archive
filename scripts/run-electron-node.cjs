const { spawn } = require('node:child_process');
const path = require('node:path');

const electronBinary = path.join(__dirname, '..', 'node_modules', 'electron', 'dist', 'electron.exe');
const projectRoot = path.join(__dirname, '..');
const args = process.argv.slice(2);

const child = spawn(electronBinary, args, {
  cwd: projectRoot,
  env: {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1'
  },
  stdio: 'inherit'
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exit(code ?? 0);
});
