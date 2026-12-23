// Nhận bản mới mà không cần xóa app. Bản mới tải ngầm rồi chờ; chỉ thay khi người dùng bấm "Cập nhật ngay".
const CHECK_EVERY_MS = 5 * 60 * 1000;
const RELOAD_AFTER_MS = 5000;

class Updater extends EventTarget {
  constructor() {
    super();
    // off: chạy không có service worker; idle; downloading; ready: bản mới đã tải đủ; failed: tải không trọn.
    this.state = 'off';
    this.checkedAt = 0;
  }

  set(state) {
    if (state === this.state) return;
    this.state = state;
    this.dispatchEvent(new Event('change'));
  }

  async start() {
    if (!('serviceWorker' in navigator) || window.self !== window.top) return;
    const worker = navigator.serviceWorker;
    const hadWorker = Boolean(worker.controller);
    worker.addEventListener('controllerchange', () => {
      if (this.applying) location.reload();
      // Một cửa sổ khác vừa chuyển sang bản mới: trang này cần tải lại, nhưng để người dùng chọn lúc.
      else if (hadWorker) this.set('ready');
    });
    this.registration = await worker.register('sw.js', { updateViaCache: 'none' });
    this.checkedAt = Date.now();
    this.set('idle');
    this.registration.addEventListener('updatefound', () => this.watch());
    this.watch();
    // App nằm trong nền nhiều ngày thì trình duyệt không tự hỏi lại, nên hỏi mỗi khi quay về.
    const again = () => { if (!document.hidden && Date.now() - this.checkedAt > CHECK_EVERY_MS) this.check(); };
    document.addEventListener('visibilitychange', again);
    window.addEventListener('online', again);
  }

  watch() {
    const { waiting, installing } = this.registration;
    // Lần cài đầu tiên không phải là cập nhật.
    if (!navigator.serviceWorker.controller) return;
    if (waiting) {
      this.set('ready');
      return;
    }
    if (!installing) return;
    this.set('downloading');
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed') this.set('ready');
      else if (installing.state === 'redundant' && this.state === 'downloading') this.set('failed');
    });
  }

  // Trả về true khi hỏi được máy chủ.
  async check() {
    if (!this.registration) return false;
    try {
      await this.registration.update();
      this.checkedAt = Date.now();
      this.watch();
      if (this.state === 'failed') this.set('idle');
      return true;
    } catch {
      return false;
    }
  }

  // Gọi sau khi dự án đã lưu xong.
  apply() {
    const { waiting } = this.registration;
    if (!waiting) {
      location.reload();
      return;
    }
    this.applying = true;
    waiting.postMessage('skipWaiting');
    setTimeout(() => location.reload(), RELOAD_AFTER_MS);
  }
}

export const updater = new Updater();
