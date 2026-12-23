// Phát thử theo thời gian thực. Chỉ giữ vài thẻ video quanh đầu phát để không tràn bộ nhớ trên Android.
import { mediaOf, totalDuration } from '../core/timeline/time.js';
import { Clip } from './clip.js';
import { gainAt, planVoices, voiceSource, voiceSpeed } from '../core/audio/mix.js';
import { pace } from '../core/timeline/source.js';
import { isAudible, speedAt } from '../core/timeline/speed.js';
import { Compositor, layerSourceTime, sceneAt, sourceTime } from '../render/compositor.js';
import { Effects } from '../render/webgl/effects.js';
import { parseCube } from '../core/lut/cube.js';
import { buildRecipe, recipeOf } from '../core/lut/recipes.js';
import { Steady } from '../core/video/steady.js';
import { readSteady } from '../media/steady.js';
import { faceFiles } from '../media/face-files.js';
import { mediaUrl } from '../storage/files.js';

const MAX_VIDEOS = 3;
const PRELOAD_SEC = 1.5;
const POSTER_HEIGHT = 320;
const PRELOAD_AUDIO_SEC = 4;
const SILENT = { volume: 0, muted: true };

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
    // So sánh Trước/Sau: vị trí vạch chia (0..1), null là tắt. Chỉ có ở Preview, không vào bản xuất.
    this.compare = null;
    this.clip = null;
    // Tắt mọi tiếng của Preview trong lúc ghi âm.
    this.hush = false;
    this.sounds = new Map();
    this.fonts = new Set(['Be Vietnam Pro']);
    this.effects = new Effects(() => this.draw());
    this.luts = new Set();
    this.steady = new Steady();
    this.steadyAsked = new Set();
    this.compositor = new Compositor((media, item) => this.frameOf(media, item), this.effects, this.steady, (item) => this.videos.get(item.id)?.at ?? null);
    this.resize();
  }

  get project() { return this.store.project; }
  get loop() { return this.project.settings.preview.abLoop; }
  // Vùng đang phát lặp; lúc xem thử một đoạn thì vùng lặp tạm nghỉ.
  get range() { return this.clip ? null : this.loop; }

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

  // Phông chỉ tải khi có chữ dùng tới; tải xong thì vẽ lại.
  loadFonts() {
    for (const { style } of this.project.textAnimations) {
      if (this.fonts.has(style.fontFamily)) continue;
      this.fonts.add(style.fontFamily);
      document.fonts.load(`600 20px "${style.fontFamily}"`, 'aầ').then(() => this.draw(), () => this.fonts.delete(style.fontFamily));
    }
  }

  // Cùng một bảng âm lượng với bộ xuất, nên fade và chuyển cảnh nghe giống nhau.
  voice(id) {
    if (this.voicesOf !== this.project) {
      this.voicesOf = this.project;
      this.voices = new Map(planVoices(this.project).map((v) => [v.id, v]));
    }
    return this.voices.get(id);
  }

  soundOf(id, t) {
    const voice = this.voice(id);
    if (this.hush || !voice || !isAudible(voiceSpeed(voice, t))) return SILENT;
    const volume = gainAt(voice, t);
    return { volume, muted: volume === 0 };
  }

  async loadLuts() {
    for (const item of this.project.lut.items) {
      if (this.luts.has(item.id)) continue;
      this.luts.add(item.id);
      const recipe = recipeOf(item);
      if (recipe) {
        this.effects.addLut(item.id, buildRecipe(recipe));
        this.draw();
        continue;
      }
      const url = await mediaUrl(item);
      if (!url) {
        this.reportMissing(item);
        continue;
      }
      this.effects.addLut(item.id, parseCube(await (await fetch(url)).text()));
      this.draw();
    }
  }

  async loadSteady() {
    for (const { steady } of this.project.media) {
      if (!steady || this.steadyAsked.has(steady.id)) continue;
      this.steadyAsked.add(steady.id);
      const track = await readSteady(steady);
      if (!track) continue;
      this.steady.add(steady.id, track);
      this.draw();
    }
  }

  // Bộ giữ mặt nằm sẵn trong app, chỉ nạp khi dự án cần.
  async loadFace() {
    if (this.faceAsked || !this.effects.supported || !this.project.reel) return;
    this.faceAsked = true;
    try {
      await this.effects.addFace(await faceFiles());
      this.draw();
    } catch {
      this.faceAsked = false;
      this.dispatchEvent(new Event('faceless'));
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
      const speed = seg.source.freeze ? 0 : speedAt(pace(seg), local);
      this.place(mediaOf(p, seg.source.mediaId), seg, sourceTime(p, seg, local), live, speed, live ? this.soundOf(seg.id, t) : SILENT);
    }
    for (const { layer, owner } of overlays) {
      const since = t - (owner?.timeRange.startSec ?? 0) - layer.timeRange.startSec;
      this.place(mediaOf(p, layer.mediaId), layer, layerSourceTime(p, layer, since), true, layer.speed, this.soundOf(layer.id, t));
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
    if (this.playing && live && speed > 0 && want < media.durationSec - 0.05) clip.play(want, speed, sound);
    else clip.hold(want);
  }

  sound(clip) {
    let entry = this.sounds.get(clip.id);
    if (entry?.mediaId === clip.mediaId) return entry.node;
    entry?.node.pause();
    const node = new Audio();
    node.preservesPitch = false;
    entry = { mediaId: clip.mediaId, node };
    this.sounds.set(clip.id, entry);
    const media = mediaOf(this.project, clip.mediaId);
    mediaUrl(media).then((url) => {
      if (this.sounds.get(clip.id) !== entry) return;
      if (url) node.src = url;
      else this.reportMissing(media);
    });
    return node;
  }

  dropSound(id) {
    const { node } = this.sounds.get(id);
    this.sounds.delete(id);
    node.pause();
    node.removeAttribute('src');
    node.load();
  }

  // Mọi track nhạc, giọng nói và SFX đang ở quanh đầu phát.
  syncAudio(force) {
    const t = this.time;
    let master = null;
    for (const clip of this.project.audioClips) {
      const voice = this.voice(clip.id);
      const near = voice && t >= voice.start - PRELOAD_AUDIO_SEC && t < voice.end;
      if (!near) {
        const node = this.sounds.get(clip.id)?.node;
        if (node && !node.paused) node.pause();
        continue;
      }
      const node = this.sound(clip);
      if (!hasSource(node)) continue;
      const speed = voiceSpeed(voice, t);
      if (!this.playing || t < voice.start || !isAudible(speed)) {
        if (!node.paused) node.pause();
        continue;
      }
      const want = voiceSource(voice, t);
      node.muted = this.hush;
      node.volume = Math.max(0, Math.min(1, gainAt(voice, t)));
      if (node.playbackRate !== speed) node.playbackRate = speed;
      const drift = (node.currentTime - want) / speed;
      if (force || Math.abs(drift) > 0.25) {
        if (!node.seeking) node.currentTime = want;
      } else if (!master && voice.master && !node.paused && !node.seeking) {
        // Tai nhạy hơn mắt nên hình bám theo đồng hồ của bản nhạc đầu tiên.
        master = clip;
        this.base += drift * 0.05;
      }
      if (node.paused && want < (node.duration || Infinity)) node.play().catch(() => {});
    }
  }

  // Phát một lượt rồi dừng về chỗ cũ, để thấy ngay hiệu ứng vừa gắn.
  preview({ startSec, endSec }) {
    this.pause();
    const back = this.time >= startSec && this.time < endSec ? this.time : startSec;
    this.seek(startSec);
    this.clip = { endSec, back };
    this.play();
  }

  play() {
    const total = totalDuration(this.project);
    if (!total) return;
    const { range } = this;
    if (range && (this.time < range.startSec || this.time >= range.endSec)) this.time = range.startSec;
    else if (this.time >= total - 0.05) this.time = 0;
    this.playing = true;
    this.base = this.time;
    this.since = performance.now();
    this.syncAudio(true);
    this.dispatchEvent(new Event('state'));
    this.frame = requestAnimationFrame(() => this.tick());
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    this.clip = null;
    cancelAnimationFrame(this.frame);
    for (const { node } of this.sounds.values()) node.pause();
    this.dispatchEvent(new Event('state'));
    this.draw();
  }

  toggle() { this.playing ? this.pause() : this.play(); }

  seek(t) {
    this.time = Math.max(0, Math.min(t, totalDuration(this.project)));
    this.base = this.time;
    this.since = performance.now();
    if (this.playing) this.syncAudio(true);
    this.draw();
  }

  tick() {
    if (!this.playing) return;
    this.time = this.base + (performance.now() - this.since) / 1000;
    const { range, clip } = this;
    const end = Math.min(range?.endSec ?? clip?.endSec ?? Infinity, totalDuration(this.project));
    if (this.time >= end) {
      if (!range) {
        this.time = end;
        this.pause();
        if (clip) this.seek(clip.back);
        return;
      }
      this.time = this.base = range.startSec;
      this.since = performance.now();
      this.syncAudio(true);
    } else this.syncAudio(false);
    this.draw();
    this.frame = requestAnimationFrame(() => this.tick());
  }

  draw() {
    this.time = Math.min(this.time, totalDuration(this.project));
    this.stamp = this.time;
    this.prepare(this.time);
    // Chỉ lúc đang phát mới được dùng chung mặt nạ người cho hai khung liền nhau; dừng lại là đúng từng khung.
    this.effects.hurry = this.playing;
    this.compositor.draw(this.ctx, this.project, this.time, this.watermark);
    if (this.compare !== null) this.drawBefore();
    this.dispatchEvent(new Event('time'));
    this.reportPicture();
  }

  // Nửa trái là hình gốc: giữ điểm cắt, tốc độ và khung, bỏ hiệu ứng, màu, LUT, tách nền, mask, chữ và lớp phủ.
  drawBefore() {
    const { width, height } = this.canvas;
    const cut = Math.round(width * this.compare);
    if (!cut) return;
    this.plain ??= { compositor: new Compositor((media, item) => this.frameOf(media, item)), canvas: new OffscreenCanvas(width, height) };
    const { compositor, canvas } = this.plain;
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    compositor.draw(canvas.getContext('2d', { alpha: false }), { ...this.project, overlays: [], textAnimations: [], reel: undefined }, this.time);
    this.ctx.drawImage(canvas, 0, 0, cut, height, 0, 0, cut, height);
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
    this.loadSteady();
    this.loadFace();
    this.loadFonts();
    const ids = new Set([...this.project.segments, ...this.project.overlays].map((x) => x.id));
    for (const id of [...this.videos.keys()]) if (!ids.has(id)) this.dropVideo(id);
    const heard = new Set(this.project.audioClips.map((c) => c.id));
    for (const id of [...this.sounds.keys()]) if (!heard.has(id)) this.dropSound(id);
    if (this.time > totalDuration(this.project)) this.seek(totalDuration(this.project));
    else this.draw();
    this.syncAudio(false);
  }
}

const hasSource = (audio) => Boolean(audio.getAttribute('src'));
