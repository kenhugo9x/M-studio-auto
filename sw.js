// Offline-first: tải sẵn toàn bộ vỏ app, sau đó đọc từ bộ nhớ đệm.
// Tăng VERSION mỗi khi phát hành để người dùng nhận bản mới.
const VERSION = 'm-studio-0.7.0';
const SHELL = [
  './',
  'assets/demo/clip-a.jpg',
  'assets/demo/clip-a.webm',
  'assets/demo/clip-b.jpg',
  'assets/demo/clip-b.webm',
  'assets/demo/clip-c.jpg',
  'assets/demo/clip-c.webm',
  'assets/demo/music-120bpm.mp3',
  'assets/demo/photo-d.jpg',
  'assets/fonts/bangers-latin-400-normal.woff2',
  'assets/fonts/bangers-vietnamese-400-normal.woff2',
  'assets/fonts/be-vietnam-pro-latin-400-normal.woff2',
  'assets/fonts/be-vietnam-pro-latin-600-normal.woff2',
  'assets/fonts/be-vietnam-pro-latin-800-italic.woff2',
  'assets/fonts/be-vietnam-pro-vietnamese-400-normal.woff2',
  'assets/fonts/be-vietnam-pro-vietnamese-600-normal.woff2',
  'assets/fonts/be-vietnam-pro-vietnamese-800-italic.woff2',
  'assets/fonts/charm-latin-700-normal.woff2',
  'assets/fonts/charm-vietnamese-700-normal.woff2',
  'assets/fonts/dancing-script-latin-600-normal.woff2',
  'assets/fonts/dancing-script-vietnamese-600-normal.woff2',
  'assets/fonts/oswald-latin-600-normal.woff2',
  'assets/fonts/oswald-vietnamese-600-normal.woff2',
  'assets/fonts/playfair-display-latin-600-normal.woff2',
  'assets/fonts/playfair-display-vietnamese-600-normal.woff2',
  'assets/icons/emblem.webp',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/mark-192.png',
  'assets/icons/maskable-192.png',
  'assets/icons/maskable-512.png',
  'assets/icons/mini-32.png',
  'assets/icons/mini-48.png',
  'assets/icons/mini-96.png',
  'assets/icons/mini-maskable-192.png',
  'assets/luts/film-fade.cube',
  'assets/luts/jade.cube',
  'assets/luts/noir.cube',
  'assets/luts/teal-orange.cube',
  'assets/luts/warm-gold.cube',
  'assets/presets/templates.json',
  'assets/thumbs/fx-beatBounce.webp',
  'assets/thumbs/fx-blur.webp',
  'assets/thumbs/fx-chroma.webp',
  'assets/thumbs/fx-cineFrame.webp',
  'assets/thumbs/fx-filmGrain.webp',
  'assets/thumbs/fx-flare.webp',
  'assets/thumbs/fx-flash.webp',
  'assets/thumbs/fx-glitch.webp',
  'assets/thumbs/fx-glow.webp',
  'assets/thumbs/fx-inkWash.webp',
  'assets/thumbs/fx-lightLeak.webp',
  'assets/thumbs/fx-particles.webp',
  'assets/thumbs/fx-petals.webp',
  'assets/thumbs/fx-rgbSplit.webp',
  'assets/thumbs/fx-shake.webp',
  'assets/thumbs/fx-windRush.webp',
  'assets/thumbs/mine.webp',
  'assets/thumbs/pack-beat-15.webp',
  'assets/thumbs/pack-beat-45.webp',
  'assets/thumbs/pack-beat-60.webp',
  'assets/thumbs/pack-cinema-15.webp',
  'assets/thumbs/pack-cinema-45.webp',
  'assets/thumbs/pack-cinema-60.webp',
  'assets/thumbs/pack-clean-15.webp',
  'assets/thumbs/pack-clean-45.webp',
  'assets/thumbs/pack-clean-60.webp',
  'assets/thumbs/pack-memory-15.webp',
  'assets/thumbs/pack-memory-45.webp',
  'assets/thumbs/pack-memory-60.webp',
  'index.html',
  'manifest.json',
  'schema/project.sample.json',
  'schema/project.schema.json',
  'schema/template.schema.json',
  'src/app/owner.js',
  'src/app/store.js',
  'src/app/version.js',
  'src/app/update.js',
  'src/audio/analyse.js',
  'src/core/animation/keyframes.js',
  'src/core/audio/beats.js',
  'src/core/audio/mix.js',
  'src/core/auto/auto-edit.js',
  'src/core/auto/my-template.js',
  'src/core/auto/overrides.js',
  'src/core/cache/hash.js',
  'src/core/export/output.js',
  'src/core/export/plan.js',
  'src/core/lut/builtin.js',
  'src/core/lut/cube.js',
  'src/core/project/defaults.js',
  'src/core/project/migrate.js',
  'src/core/project/validate.js',
  'src/core/timeline/beat-tools.js',
  'src/core/timeline/clip-tools.js',
  'src/core/timeline/convert.js',
  'src/core/timeline/edit.js',
  'src/core/timeline/edited.js',
  'src/core/timeline/layer-tools.js',
  'src/core/timeline/locks.js',
  'src/core/timeline/source.js',
  'src/core/timeline/speed.js',
  'src/core/timeline/time.js',
  'src/core/timeline/tracks.js',
  'src/export/chunks.js',
  'src/export/encoder-check.js',
  'src/export/engine.js',
  'src/export/job.js',
  'src/export/sources.js',
  'src/main.js',
  'src/media/import.js',
  'src/media/thumbs.js',
  'src/preview/clip.js',
  'src/preview/player.js',
  'src/render/compositor.js',
  'src/render/effect-spec.js',
  'src/render/look.js',
  'src/render/transitions.js',
  'src/render/watermark.js',
  'src/render/webgl/effects.js',
  'src/storage/db.js',
  'src/storage/device.js',
  'src/storage/files.js',
  'src/ui/about.js',
  'src/ui/add-menu.js',
  'src/ui/auto.js',
  'src/ui/beat-detect.js',
  'src/ui/compare.js',
  'src/ui/confirm.js',
  'src/ui/dom.js',
  'src/ui/drawer.js',
  'src/ui/drawers/effects.js',
  'src/ui/drawers/templates.js',
  'src/ui/export-screen.js',
  'src/ui/fields.js',
  'src/ui/home.js',
  'src/ui/media-pick.js',
  'src/ui/my-templates.js',
  'src/ui/preview-grip.js',
  'src/ui/quick-sheets.js',
  'src/ui/report.js',
  'src/ui/sheet.js',
  'src/ui/tabs/audio.js',
  'src/ui/tabs/edit.js',
  'src/ui/tabs/layer.js',
  'src/ui/timeline/timeline.js',
  'src/ui/tools/effect-panel.js',
  'src/ui/tools/frame-picker.js',
  'src/ui/tools/picture.js',
  'src/ui/tools/speed-panel.js',
  'src/ui/update-bar.js',
  'src/workers/beat.worker.js',
  'src/workers/export.worker.js',
  'styles/components.css',
  'styles/layout.css',
  'styles/tokens.css',
  'vendor/mediabunny/mediabunny.min.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => caches.keys())
      // Bản 0.5.0 trở về trước không có nút cập nhật nên phải tự thay chúng; các bản sau chờ người dùng bấm.
      .then((keys) => (keys.some((k) => /^m-studio-0\.[0-5]\./.test(k)) ? self.skipWaiting() : null)),
  );
});

self.addEventListener('message', ({ data }) => { if (data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('m-studio-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(respond(request));
});

async function respond(request) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
  if (!hit) return fetch(request);
  const range = request.headers.get('range');
  return range ? slice(hit, range) : hit;
}

// Thẻ video và audio xin từng khúc; bộ nhớ đệm chỉ giữ bản đầy đủ nên phải tự cắt.
async function slice(response, range) {
  const body = await response.blob();
  const [, from, to] = /bytes=(\d*)-(\d*)/.exec(range) ?? [];
  const start = from ? Number(from) : Math.max(0, body.size - Number(to));
  const end = from && to ? Math.min(Number(to), body.size - 1) : body.size - 1;
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${body.size}` } });
  return new Response(body.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': response.headers.get('Content-Type') ?? '',
      'Content-Range': `bytes ${start}-${end}/${body.size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}
