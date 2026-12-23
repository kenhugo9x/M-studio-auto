// Tệp do tools/packs/build.mjs sinh ra. Dung lượng là số byte thật của từng tệp trong thư mục packs.
export const PACKS = [
  { id: 'motion', name: 'Rung & Zoom', version: 1, effects: ['fisheye', 'ghostShake', 'impact', 'smear', 'spinBlur', 'wave'], files: [{ file: 'motion.json', bytes: 2581 }] },
  { id: 'retro', name: 'Retro', version: 1, effects: ['crt', 'duotone', 'halftone', 'oldFilm', 'pixel', 'sketch', 'thermal', 'vhs'], files: [{ file: 'retro.json', bytes: 6317 }] },
  { id: 'nature', name: 'Thiên nhiên', version: 1, effects: ['bokeh', 'butterflies', 'fog', 'rain', 'rays', 'snow', 'sparks', 'stars'], files: [{ file: 'nature.json', bytes: 8058 }] },
  { id: 'multi', name: 'Nhân bản', version: 1, effects: ['gridPop', 'kaleido', 'mirrorTwin', 'prism', 'shards', 'trio'], files: [{ file: 'multi.json', bytes: 3587 }] },
  { id: 'body', name: 'Cơ thể & làm đẹp', version: 1, effects: ['bodyAura', 'bodyBlur', 'bodyClones', 'bodyMono', 'bodyOutline', 'bodySpot', 'skinBright', 'skinSmooth'], files: [{ file: 'body.json', bytes: 3948 }, { file: 'person.bin', bytes: 222624 }, { file: 'segment.wasm', bytes: 18124 }] },
];
