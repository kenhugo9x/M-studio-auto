// Gói các shader trong tools/packs/<gói>/ thành packs/<gói>.json và ghi dung lượng thật vào src/render/pack-catalog.js.
// Chạy: node tools/packs/build.mjs
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../..');
// Bản nhòe của hình mà shader cần: bán kính gốc và phần tăng theo cường độ.
const SOFT = { thermal: [0.012, 0], sketch: [0.011, 0], bodyBlur: [0.01, 0.09], skinBright: [0.012, 0] };
const PACKS = [
  { id: 'motion', name: 'Rung & Zoom', version: 1 },
  { id: 'retro', name: 'Retro', version: 1 },
  { id: 'nature', name: 'Thiên nhiên', version: 1 },
  { id: 'multi', name: 'Nhân bản', version: 1 },
  { id: 'body', name: 'Cơ thể & làm đẹp', version: 1, extra: ['person.bin', 'segment.wasm'] },
];

const catalog = PACKS.map(({ id, name, version, extra = [] }) => {
  const shaders = {};
  for (const file of readdirSync(join(HERE, id)).sort()) shaders[basename(file, '.glsl')] = readFileSync(join(HERE, id, file), 'utf8').trim();
  const soft = Object.fromEntries(Object.entries(SOFT).filter(([type]) => shaders[type]));
  writeFileSync(join(ROOT, 'packs', `${id}.json`), JSON.stringify({ id, version, soft, shaders }));
  const files = [`${id}.json`, ...extra].map((file) => ({ file, bytes: statSync(join(ROOT, 'packs', file)).size }));
  return { id, name, version, effects: Object.keys(shaders), files };
});

const line = (p) => `  { id: '${p.id}', name: '${p.name}', version: ${p.version}, effects: [${p.effects.map((e) => `'${e}'`).join(', ')}], files: [${p.files.map((f) => `{ file: '${f.file}', bytes: ${f.bytes} }`).join(', ')}] },`;
writeFileSync(join(ROOT, 'src/render/pack-catalog.js'), `// Tệp do tools/packs/build.mjs sinh ra. Dung lượng là số byte thật của từng tệp trong thư mục packs.
export const PACKS = [
${catalog.map(line).join('\n')}
];
`);
for (const p of catalog) console.log(p.id, p.effects.length, 'hiệu ứng', p.files.reduce((s, f) => s + f.bytes, 0), 'byte');
