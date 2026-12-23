// Ghi lại danh sách tệp tải sẵn kèm mã băm vào sw.js. Chạy sau mỗi lần sửa mã, trước khi phát hành: node tools/shell.mjs
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const SKIP = ['LICENSE.txt', 'LICENSE', 'README.md', 'logo-source.png'];

const walk = (dir) => readdirSync(new URL(`${dir}/`, root), { withFileTypes: true })
  .sort((a, b) => (a.name < b.name ? -1 : 1))
  .flatMap((x) => (x.isDirectory() ? walk(`${dir}/${x.name}`) : SKIP.includes(x.name) ? [] : [`${dir}/${x.name}`]));

export function shellText() {
  const files = ['./', 'index.html', 'manifest.json', ...['assets', 'src', 'styles', 'schema', 'vendor'].flatMap(walk)];
  const hash = (path) => createHash('sha256').update(readFileSync(new URL(path === './' ? 'index.html' : path, root))).digest('hex').slice(0, 12);
  return `const SHELL = {\n${files.map((path) => `  '${path}': '${hash(path)}',`).join('\n')}\n};`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sw = new URL('sw.js', root);
  writeFileSync(sw, readFileSync(sw, 'utf8').replace(/const SHELL = \{[\s\S]*?\n\};/, () => shellText()));
}
