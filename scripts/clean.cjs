const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.join(__dirname, '..');

for (const relativePath of ['dist', 'dist-electron', 'release']) {
  fs.rmSync(path.join(projectRoot, relativePath), {
    force: true,
    recursive: true
  });
}
