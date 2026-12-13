import { copyFileSync, cpSync } from 'node:fs';

for (const dir of ['assets', 'ocr']) {
  cpSync('dist/' + dir, dir, { recursive: true });
}
copyFileSync('dist/index.html', 'index.html');
