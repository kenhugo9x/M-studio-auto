// Một thẻ video kèm ảnh chụp khung hình gần nhất. Khi dừng, Preview vẽ từ ảnh chụp chứ không vẽ thẳng từ thẻ video,
// vì Chrome trên Android có thể chưa giải mã khung nào, hoặc bỏ khung đã giải mã, cho tới khi video thật sự chạy.
const FRAME_SEC = 0.017;
// Tua đúng vào ranh giới hai khung thì trình duyệt lấy khung trước, còn bản xuất lấy khung sau.
const EDGE_SEC = 0.001;
const RETRY_MS = [250, 400, 1000, 2000, 4000];
const WAKE_MS = 1500;

let tiny;
function isBlank(canvas) {
  tiny ??= new OffscreenCanvas(8, 8).getContext('2d', { willReadFrequently: true });
  tiny.clearRect(0, 0, 8, 8);
  tiny.drawImage(canvas, 0, 0, 8, 8);
  const { data } = tiny.getImageData(0, 0, 8, 8);
  for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] > 0) return false;
  return true;
}

export class Clip {
  constructor(mediaId, maxHeight, onChange, onError) {
    this.mediaId = mediaId;
    this.maxHeight = maxHeight;
    this.onChange = onChange;
    this.still = null;
    this.spare = null;
    this.want = null;
    this.done = false;
    this.stuck = false;
    this.running = false;
    this.waking = false;
    this.tries = 0;
    this.timer = 0;
    this.dropped = false;
    // Giây của khung hình trình duyệt vừa đưa lên khi đang chạy.
    this.shown = null;
    this.node = document.createElement('video');
    Object.assign(this.node, { playsInline: true, preload: 'auto', muted: true });
    // Đổi tốc độ thì cao độ đổi theo, giống bản xuất.
    this.node.preservesPitch = false;
    for (const type of ['loadedmetadata', 'loadeddata', 'seeked']) this.node.addEventListener(type, () => this.advance());
    this.node.onerror = () => { if (!this.dropped) onError(); };
    this.watch();
  }

  load(url) { this.node.src = url; }

  get live() { return this.node.readyState >= 2 && !this.node.seeking; }

  // Hình dùng để ghép: đang phát thì lấy thẳng từ video, còn lại lấy ảnh chụp.
  get picture() { return this.running && this.live && !this.node.paused ? this.node : this.still; }

  // Giây của khung đang được vẽ, hoặc null khi trình duyệt không cho biết.
  get at() { return this.picture === this.node ? this.shown : null; }

  // Nghe mọi khung trình duyệt đưa lên. Khung đúng có thể tới sau sự kiện seeked, và khung tới đầu tiên có khi vẫn là khung cũ,
  // nên lúc đang dừng cứ có khung mới là chụp lại.
  watch() {
    if (this.dropped || !this.node.requestVideoFrameCallback) return;
    this.node.requestVideoFrameCallback((_, { mediaTime }) => {
      this.shown = mediaTime;
      this.watch();
      if (this.running || this.waking || this.dropped || !this.live) return;
      if (this.capture()) this.onChange();
    });
  }

  play(want, speed, sound) {
    const { node } = this;
    if (!this.running) this.shown = null;
    this.running = true;
    this.want = null;
    clearTimeout(this.timer);
    if (node.readyState < 1) return;
    if (node.playbackRate !== speed) node.playbackRate = speed;
    node.muted = sound.muted || sound.volume === 0;
    node.volume = Math.min(1, sound.volume);
    if (Math.abs(node.currentTime - want) > 0.2 * Math.max(1, speed) && !node.seeking) this.seek(want);
    if (node.paused) node.play().catch(() => { node.muted = true; });
  }

  // Dừng và lấy cho được khung hình ở giây `want`.
  hold(want) {
    this.running = false;
    if (!this.node.paused && !this.waking) this.node.pause();
    if (this.want !== want) {
      this.want = want;
      this.done = this.stuck = false;
      this.tries = 0;
      clearTimeout(this.timer);
      this.timer = 0;
    }
    this.step();
  }

  step() {
    const { node } = this;
    if (this.done || this.waking || this.dropped || this.want === null) return;
    if (node.readyState >= 1 && !node.seeking) {
      if (Math.abs(node.currentTime - this.want) > FRAME_SEC) this.seek(this.want);
      else if (this.live && this.capture()) {
        this.done = true;
        clearTimeout(this.timer);
        this.timer = 0;
        return;
      }
    }
    if (!this.timer && !this.stuck) this.timer = setTimeout(() => this.retry(), RETRY_MS[this.tries]);
  }

  advance() {
    if (this.running || this.dropped) return;
    // Đã có hình tạm từ lúc phát câm: khung đúng vừa tới thì chụp lại.
    if (this.done && !this.waking) this.capture();
    this.step();
    this.onChange();
  }

  async retry() {
    this.timer = 0;
    if (this.running || this.done || this.dropped) return;
    this.tries += 1;
    if (this.tries > 1 || this.live) await this.wake();
    if (this.running || this.done || this.dropped) return;
    if (this.tries >= RETRY_MS.length) {
      this.stuck = true;
      this.onChange();
    } else this.step();
  }

  // Phát câm trong chốc lát để buộc trình duyệt giải mã, chụp lại rồi dừng.
  async wake() {
    const { node, want } = this;
    if (this.waking || node.ended) return;
    this.waking = true;
    node.muted = true;
    let expire;
    const limit = new Promise((resolve) => { expire = setTimeout(resolve, WAKE_MS); });
    const frame = new Promise((resolve) => {
      if (node.requestVideoFrameCallback) node.requestVideoFrameCallback(resolve);
      else node.addEventListener('timeupdate', resolve, { once: true });
    });
    try {
      await Promise.race([node.play().then(() => frame), limit]);
    } catch {
      // Trình duyệt chặn tự phát; lần chạm vào nút Phát sẽ mở được.
    }
    clearTimeout(expire);
    this.waking = false;
    if (this.dropped || this.running) return;
    const captured = this.live && this.capture(true);
    node.pause();
    if (this.want !== want) this.step();
    else if (captured) {
      this.done = true;
      // Lúc phát câm video đã trôi đi vài khung: đã có hình để hiện, giờ quay lại lấy đúng khung cần.
      if (Math.abs(node.currentTime - want) > FRAME_SEC) this.seek(want);
    }
    this.onChange();
  }

  seek(want) {
    this.capture();
    this.node.currentTime = want + EDGE_SEC;
  }

  // Khung đen tuyệt đối thường là chưa giải mã xong, nên chỉ nhận khi `trust`.
  capture(trust = false) {
    const { node } = this;
    if (!this.live || !node.videoWidth) return false;
    const scale = Math.min(1, this.maxHeight / node.videoHeight);
    const width = Math.max(1, Math.round(node.videoWidth * scale));
    const height = Math.max(1, Math.round(node.videoHeight * scale));
    if (this.spare?.width !== width || this.spare.height !== height) this.spare = new OffscreenCanvas(width, height);
    this.spare.getContext('2d').drawImage(node, 0, 0, width, height);
    if (!trust && isBlank(this.spare)) return false;
    [this.still, this.spare] = [this.spare, this.still];
    return true;
  }

  drop() {
    this.dropped = true;
    clearTimeout(this.timer);
    this.node.pause();
    this.node.onerror = null;
    this.node.removeAttribute('src');
    this.node.load();
  }
}
