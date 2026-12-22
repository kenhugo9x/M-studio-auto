// Phát thử theo thời gian thực. Chỉ giữ vài thẻ video quanh đầu phát để không tràn bộ nhớ trên Android.
import { mediaOf, totalDuration } from '../core/timeline/time.js';
import { Compositor, sceneAt, sourceTime } from '../render/compositor.js';
import { mediaUrl } from '../storage/files.js';

const MAX_VIDEOS = 3;
const PRELOAD_SEC = 1.5;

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
    this.missing = new Set();
    this.watermark = null;
    this.music = new Audio();
    this.musicId = null;
    this.compositor = new Compositor((media, item) => this.frameOf(media, item));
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
    const entry = this.videos.get(item.id);
    return entry && entry.node.readyState >= 2 ? entry.node : null;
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

  video(media, item) {
    let entry = this.videos.get(item.id);
    if (entry && entry.mediaId !== media.id) {
      this.dropVideo(item.id);
      entry = null;
    }
    if (!entry) {
      const node = document.createElement('video');
      Object.assign(node, { playsInline: true, preload: 'auto', muted: true });
      entry = { node, mediaId: media.id, usedAt: 0, pending: true };
      this.videos.set(item.id, entry);
      node.onseeked = () => { if (!this.playing) this.draw(); };
      node.onloadeddata = () => { entry.pending = false; if (!this.playing) this.draw(); };
      node.onerror = () => this.reportMissing(media);
      this.redrawOnFrame(node);
      mediaUrl(media).then((url) => {
        if (this.videos.get(item.id) !== entry) return;
        if (url) node.src = url;
        else this.reportMissing(media);
      });
    }
    entry.usedAt = performance.now();
    return entry;
  }

  // Sự kiện seeked có thể tới trước khi khung hình sẵn sàng, nhất là trên điện thoại.
  redrawOnFrame(node) {
    node.requestVideoFrameCallback?.(() => { if (!this.playing) this.draw(); });
  }

  dropVideo(id) {
    const { node } = this.videos.get(id);
    this.videos.delete(id);
    node.pause();
    node.onerror = node.onseeked = node.onloadeddata = null;
    node.removeAttribute('src');
    node.load();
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
    for (const [id, entry] of this.videos) if (entry.stamp !== t && !entry.node.paused) entry.node.pause();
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
    const entry = this.video(media, item);
    entry.stamp = this.stamp;
    const { node } = entry;
    if (node.readyState < 1) return;
    const ended = want >= media.durationSec - 0.05;
    if (this.playing && live && !ended) {
      node.playbackRate = speed;
      node.muted = sound.muted || sound.volume === 0;
      node.volume = Math.min(1, sound.volume);
      if (Math.abs(node.currentTime - want) > 0.2 && !node.seeking) node.currentTime = want;
      if (node.paused) node.play().catch(() => { node.muted = true; });
    } else {
      if (!node.paused) node.pause();
      if (Math.abs(node.currentTime - want) > 0.017 && !node.seeking) {
        node.currentTime = want;
        this.redrawOnFrame(node);
      }
    }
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
  }

  // Sau khi sửa dự án: đổi khung, dừng phần thừa rồi vẽ lại tại chỗ.
  refresh() {
    this.resize();
    const ids = new Set([...this.project.segments, ...this.project.overlays].map((x) => x.id));
    for (const id of [...this.videos.keys()]) if (!ids.has(id)) this.dropVideo(id);
    if (this.time > totalDuration(this.project)) this.seek(totalDuration(this.project));
    else this.draw();
    this.syncMusic(false);
  }
}

const hasSource = (audio) => Boolean(audio.getAttribute('src'));
