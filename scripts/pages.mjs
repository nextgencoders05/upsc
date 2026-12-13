import { copyFileSync, cpSync } from 'node:fs';

for (const dir of ['assets', 'ocr']) {
  cpSync('dist/' + dir, dir, { recursive: true });
}
copyFileSync('dist/index.html', 'index.html');
for (const name of ['app.webmanifest','sankalp-180.png','sankalp-192.png','sankalp-512.png']) {
  copyFileSync('dist/' + name, name);
}
