// Nhận bản mới mà không cần xóa app. Bản mới tải ngầm rồi chờ; thay khi người dùng bấm "Cập nhật ngay",
// hoặc ngay lúc mở app, khi chưa có gì đang sửa dở.
const CHECK_EVERY_MS = 5 * 60 * 1000;
const RELOAD_AFTER_MS = 5000;
const QUIET_MS = 60000;
const ANSWER_MS = 20000;
const TRIED = 'm-studio-update-tried';

class Updater extends EventTarget {
  constructor() {
    super();
    // off: chạy không có service worker; idle; downloading; ready: bản mới đã tải đủ; failed: tải không trọn.
    this.state = 'off';
    this.checkedAt = 0;
    this.percent = null;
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
    worker.addEventListener('message', ({ data }) => {
      if (data?.type !== 'install-progress' || !hadWorker) return;
      this.percent = data.percent;
      if (this.state === 'failed') this.set('downloading');
      if (this.state !== 'downloading') return;
      this.expectProgress();
      this.dispatchEvent(new Event('change'));
    });
    worker.startMessages();
    // Khi bản mới đang tải dở, `register` chờ tải xong mới trả lời. Lấy đăng ký có sẵn trước để báo được ngay.
    const joined = worker.register('sw.js', { updateViaCache: 'none' });
    joined.catch(() => {});
    this.registration = (hadWorker && await worker.getRegistration()) || await joined;
    this.checkedAt = Date.now();
    this.set('idle');
    this.registration.addEventListener('updatefound', () => this.watch());
    if (this.registration.waiting && hadWorker && !sessionStorage.getItem(TRIED)) {
      // Chỉ tự thay một lần mỗi phiên, để không tải lại trang mãi nếu trình duyệt từ chối.
      sessionStorage.setItem(TRIED, '1');
      this.apply();
      return;
    }
    this.watch();
    // App nằm trong nền nhiều ngày thì trình duyệt không tự hỏi lại, nên hỏi mỗi khi quay về.
    const again = () => { if (!document.hidden && (this.state === 'failed' || Date.now() - this.checkedAt > CHECK_EVERY_MS)) this.check(); };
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
    if (installing === this.watched) return;
    this.watched = installing;
    this.percent = null;
    this.set('downloading');
    this.expectProgress();
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed') this.set('ready');
      else if (installing.state === 'redundant' && this.state === 'downloading') this.set('failed');
    });
  }

  // Lâu không có tin gì từ phần tải thì mở lại nút thử, thay vì hiện "đang tải" mãi.
  expectProgress() {
    clearTimeout(this.quiet);
    this.quiet = setTimeout(() => { if (this.state === 'downloading') this.set('failed'); }, QUIET_MS);
  }

  // Trả về true khi hỏi được máy chủ.
  async check() {
    if (!this.registration) return false;
    try {
      const late = new Promise((_, reject) => { setTimeout(() => reject(new Error('late')), ANSWER_MS); });
      await Promise.race([this.registration.update(), late]);
      this.checkedAt = Date.now();
      this.watch();
      if (this.state === 'failed') this.set(this.registration.installing ? 'downloading' : 'idle');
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
