// Phát thử theo thời gian thực. Chỉ giữ vài thẻ video quanh đầu phát để không tràn bộ nhớ trên Android.
import { mediaOf, totalDuration } from '../core/timeline/time.js';
import { Clip } from './clip.js';
import { Compositor, sceneAt, sourceTime } from '../render/compositor.js';
import { Effects } from '../render/webgl/effects.js';
import { parseCube } from '../core/lut/cube.js';
import { mediaUrl } from '../storage/files.js';

const MAX_VIDEOS = 3;
const PRELOAD_SEC = 1.5;
const POSTER_HEIGHT = 320;

export class Player extends EventTarget {
  constructor(canvas, store) {
    super();
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.store = store;
    this.time = 0;
    this.playing = false;
    this.videos = new Map();
    this.images = new Map();
    this.posters = new Map();
    this.picture = 'ready';
    this.missing = new Set();
    this.watermark = null;
    this.music = new Audio();
    this.musicId = null;
    this.effects = new Effects(() => this.draw());
    this.luts = new Set();
    this.compositor = new Compositor((media, item) => this.frameOf(media, item), this.effects);
    this.resize();
  }

  get project() { return this.store.project; }
  get loop() { return this.project.settings.preview.abLoop; }

  resize() {
    const { width, height, preview } = this.project.settings;
    const scale = preview.proxyHeight / Math.min(width, height);
    const w = Math.round(width * scale);
    const h = Math.round(height * scale);
    if (this.canvas.width !== w || this.canvas.height !== h) Object.assign(this.canvas, { width: w, height: h });
  }

  frameOf(media, item) {
    if (!media) return null;
    if (media.kind === 'image') return this.images.get(media.id)?.ready ? this.images.get(media.id).node : null;
    return this.videos.get(item.id)?.picture ?? this.poster(media);
  }

  // Ảnh thay thế trong lúc chờ khung hình thật: ảnh kèm sẵn của clip mẫu, hoặc ảnh nhỏ giữ lại từ lần xem trước.
  poster(media) {
    if (!this.posters.has(media.id)) {
      this.posters.set(media.id, null);
      if (media.path.startsWith('assets/')) {
        const node = new Image();
        node.onload = () => {
          if (!this.posters.get(media.id)) this.posters.set(media.id, node);
          if (!this.playing) this.draw();
        };
        node.src = media.path.replace(/\.\w+$/, '.jpg');
      }
    }
    return this.posters.get(media.id);
  }

  async loadImage(media) {
    if (this.images.has(media.id)) return;
    const entry = { node: new Image(), ready: false };
    this.images.set(media.id, entry);
    const url = await mediaUrl(media);
    if (!url) return this.reportMissing(media);
    entry.node.onload = () => { entry.ready = true; this.draw(); };
    entry.node.onerror = () => this.reportMissing(media);
    entry.node.src = url;
  }

  async loadLuts() {
    for (const item of this.project.lut.items) {
      if (this.luts.has(item.id)) continue;
      this.luts.add(item.id);
      const url = await mediaUrl(item);
      if (!url) {
        this.reportMissing(item);
        continue;
      }
      this.effects.addLut(item.id, parseCube(await (await fetch(url)).text()));
      this.draw();
    }
  }

  video(media, item) {
    let clip = this.videos.get(item.id);
    if (clip && clip.mediaId !== media.id) {
      this.dropVideo(item.id);
      clip = null;
    }
    if (!clip) {
      clip = new Clip(media.id, this.canvas.height, () => { if (!this.playing) this.draw(); }, () => this.reportMissing(media));
      this.videos.set(item.id, clip);
      mediaUrl(media).then((url) => {
        if (clip.dropped) return;
        if (url) clip.load(url);
        else this.reportMissing(media);
      });
    }
    clip.usedAt = performance.now();
    return clip;
  }

  dropVideo(id) {
    const clip = this.videos.get(id);
    this.videos.delete(id);
    if (clip.still) {
      const scale = Math.min(1, POSTER_HEIGHT / clip.still.height);
      const small = new OffscreenCanvas(Math.max(1, Math.round(clip.still.width * scale)), Math.round(clip.still.height * scale));
      small.getContext('2d').drawImage(clip.still, 0, 0, small.width, small.height);
      this.posters.set(clip.mediaId, small);
    }
    clip.drop();
  }

  reportMissing(media) {
    if (this.missing.has(media.id)) return;
    this.missing.add(media.id);
    this.dispatchEvent(new CustomEvent('missing', { detail: media }));
  }

  // Đưa từng thẻ video tới đúng khung hình cần dùng.
  prepare(t) {
    const p = this.project;
    const scene = sceneAt(p, t);
    const visible = [scene.from, scene.to].filter(Boolean);
    const index = p.segments.indexOf(visible.at(-1));
    const next = p.segments[index + 1];
    const preload = next && next.timeRange.startSec - t < PRELOAD_SEC ? [next] : [];
    const overlays = p.overlays
      .map((layer) => ({ layer, owner: p.segments.find((s) => s.id === layer.segmentId) }))
      .filter(({ layer, owner }) => (owner ? visible.includes(owner) : t >= layer.timeRange.startSec && t < layer.timeRange.endSec));

    for (const seg of [...visible, ...preload]) {
      const live = visible.includes(seg);
      const local = live ? t - seg.timeRange.startSec : 0;
      this.place(mediaOf(p, seg.source.mediaId), seg, sourceTime(p, seg, local), live, seg.source.speed, seg.source);
    }
    for (const { layer, owner } of overlays) {
      const at = t - (owner?.timeRange.startSec ?? 0) - layer.timeRange.startSec + layer.sourceInSec;
      this.place(mediaOf(p, layer.mediaId), layer, Math.max(0, at), true, 1, { volume: 0, muted: true });
    }
    for (const clip of this.videos.values()) {
      if (clip.stamp === t) continue;
      clip.running = false;
      if (!clip.node.paused && !clip.waking) clip.node.pause();
    }
    const spare = [...this.videos].sort((a, b) => a[1].usedAt - b[1].usedAt);
    while (this.videos.size > MAX_VIDEOS && spare.length) {
      const [id, entry] = spare.shift();
      if (entry.stamp !== t) this.dropVideo(id);
    }
    const images = new Set([...visible, ...preload].map((s) => s.source.mediaId).concat(p.overlays.map((o) => o.mediaId)));
    for (const id of this.images.keys()) if (!images.has(id)) this.images.delete(id);
  }

  place(media, item, want, live, speed, sound) {
    if (!media) return;
    if (media.kind === 'image') {
      this.loadImage(media);
      return;
    }
    const clip = this.video(media, item);
    clip.stamp = this.stamp;
    clip.visible = live;
    if (this.playing && live && want < media.durationSec - 0.05) clip.play(want, speed, sound);
    else clip.hold(want);
  }

  async syncMusic(force) {
    const clip = this.project.audioClips.find((c) => c.role === 'music' && c.segmentId === null);
    const media = clip && mediaOf(this.project, clip.mediaId);
    if ((media?.id ?? null) !== this.musicId) {
      this.musicId = media?.id ?? null;
      this.music.pause();
      const url = media ? await mediaUrl(media) : null;
      if (media && !url) this.reportMissing(media);
      if (this.musicId !== (media?.id ?? null)) return;
      if (url) this.music.src = url;
      else this.music.removeAttribute('src');
    }
    if (!hasSource(this.music) || !clip) return;
    const { startSec, endSec } = clip.timeRange;
    const inside = this.time >= startSec && this.time < endSec;
    if (!this.playing || !inside) {
      if (!this.music.paused) this.music.pause();
      return;
    }
    const want = this.time - startSec + clip.sourceInSec;
    const fadeIn = clip.fadeInSec ? (this.time - startSec) / clip.fadeInSec : 1;
    const fadeOut = clip.fadeOutSec ? (endSec - this.time) / clip.fadeOutSec : 1;
    this.music.volume = Math.max(0, Math.min(1, clip.volume * Math.min(1, fadeIn, fadeOut)));
    const drift = this.music.currentTime - want;
    if (force || Math.abs(drift) > 0.25) {
      if (!this.music.seeking) this.music.currentTime = want;
    } else if (!this.music.paused && !this.music.seeking) {
      // Tai nhạy hơn mắt nên hình bám theo đồng hồ của nhạc.
      this.base += drift * 0.05;
    }
    if (this.music.paused) this.music.play().catch(() => {});
  }

  play() {
    const total = totalDuration(this.project);
    if (this.loop && (this.time < this.loop.startSec || this.time >= this.loop.endSec)) this.time = this.loop.startSec;
    else if (this.time >= total - 0.05) this.time = 0;
    this.playing = true;
    this.base = this.time;
    this.since = performance.now();
    this.syncMusic(true);
    this.dispatchEvent(new Event('state'));
    this.frame = requestAnimationFrame(() => this.tick());
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.frame);
    this.music.pause();
    this.dispatchEvent(new Event('state'));
    this.draw();
  }

  toggle() { this.playing ? this.pause() : this.play(); }

  seek(t) {
    this.time = Math.max(0, Math.min(t, totalDuration(this.project)));
    this.base = this.time;
    this.since = performance.now();
    if (this.playing) this.syncMusic(true);
    this.draw();
  }

  tick() {
    if (!this.playing) return;
    this.time = this.base + (performance.now() - this.since) / 1000;
    const end = Math.min(this.loop?.endSec ?? Infinity, totalDuration(this.project));
    if (this.time >= end) {
      if (!this.loop) {
        this.time = end;
        this.pause();
        return;
      }
      this.time = this.base = this.loop.startSec;
      this.since = performance.now();
      this.syncMusic(true);
    } else this.syncMusic(false);
    this.draw();
    this.frame = requestAnimationFrame(() => this.tick());
  }

  draw() {
    this.time = Math.min(this.time, totalDuration(this.project));
    this.stamp = this.time;
    this.prepare(this.time);
    this.compositor.draw(this.ctx, this.project, this.time, this.watermark);
    this.dispatchEvent(new Event('time'));
    this.reportPicture();
  }

  // Báo cho giao diện biết khung đang hiện là hình thật, đang chờ, hay không lấy được.
  reportPicture() {
    const waiting = [...this.videos.values()].filter((c) => c.stamp === this.stamp && c.visible && !c.picture);
    const picture = !waiting.length ? 'ready' : waiting.some((c) => c.stuck) ? 'stuck' : 'loading';
    if (picture === this.picture) return;
    this.picture = picture;
    this.dispatchEvent(new Event('picture'));
  }

  // Sau khi sửa dự án: đổi khung, dừng phần thừa rồi vẽ lại tại chỗ.
  refresh() {
    this.resize();
    this.loadLuts();
    const ids = new Set([...this.project.segments, ...this.project.overlays].map((x) => x.id));
    for (const id of [...this.videos.keys()]) if (!ids.has(id)) this.dropVideo(id);
    if (this.time > totalDuration(this.project)) this.seek(totalDuration(this.project));
    else this.draw();
    this.syncMusic(false);
  }
}

const hasSource = (audio) => Boolean(audio.getAttribute('src'));
