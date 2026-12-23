import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shellText } from '../../tools/shell.mjs';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('danh sách tải sẵn trong sw.js đủ tệp và đúng mã băm; sai thì máy người dùng không lên được bản mới', () => {
  assert.ok(read('sw.js').includes(shellText()), 'Chạy: node tools/shell.mjs');
});

test('số phiên bản khớp nhau ở mọi nơi', () => {
  const { version } = JSON.parse(read('package.json'));
  assert.ok(read('sw.js').includes(`'m-studio-${version}'`));
  assert.ok(read('src/app/version.js').includes(`'${version}'`));
  assert.ok(read('README.md').includes(`bản ${version}`));
});
