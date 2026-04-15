const { spawn } = require('node:child_process');
const path = require('node:path');

const electronBinary = require('electron');
const projectRoot = path.join(__dirname, '..');
const args = process.argv.slice(2);

const childEnv = { ...process.env };
delete childEnv.ELECTRON_RUN_AS_NODE;

const launchArgs = ['.'];
if (args.includes('--no-devtools')) {
  childEnv.SOURCE_ARCHIVE_OPEN_DEVTOOLS = '0';
}

const child = spawn(electronBinary, launchArgs, {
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
