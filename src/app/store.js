// Trạng thái duy nhất của app: dự án, lựa chọn, hoàn tác và tự lưu.
import { EditError } from '../core/timeline/time.js';
import { findItem } from '../core/timeline/layer-tools.js';
import { lightly } from '../core/timeline/edit.js';
import { refreshCacheStatus } from '../core/cache/hash.js';
import { dbPut } from '../storage/db.js';
import { toast } from '../ui/dom.js';

const HISTORY_LIMIT = 50;

export class Store extends EventTarget {
  constructor(project) {
    super();
    this.project = project;
    this.selectedId = project.segments[0]?.id ?? null;
    // Chữ, lớp chồng, âm thanh hoặc hiệu ứng đang chọn; null thì công cụ tác động lên đoạn đang chọn.
    this.itemId = null;
    this.tool = null;
    this.beatEdit = false;
    this.drawer = null;
    this.stash = {};
    // null: tầng gốc, chỉ có thanh tab. Có giá trị: tầng công cụ của tab đó.
    this.tab = null;
    // Hàng nút phụ của timeline (bám beat, lặp A-B, phóng to...) đang mở hay không.
    this.more = false;
    this.exact = project.mode === 'manual';
    this.swapFrom = null;
    this.lastChanged = new Set();
    this.past = [];
    this.future = [];
  }

  get selected() {
    return this.project.segments.find((s) => s.id === this.selectedId) ?? null;
  }

  get item() { return findItem(this.project, this.itemId); }

  emit(kind) {
    this.dispatchEvent(new CustomEvent('change', { detail: kind }));
  }

  // Chạy một thao tác sửa. `describe` nhận báo cáo và trả về câu thông báo.
  edit(action, describe) {
    let result;
    const peeked = Boolean(this.settled);
    this.endPeek();
    try {
      result = action(this.project);
    } catch (error) {
      if (!(error instanceof EditError)) throw error;
      toast(error.message, true);
      // Thanh trượt và hình đang ở giá trị vừa bị từ chối, phải vẽ lại theo dự án thật.
      this.emit(peeked ? 'project' : 'view');
      return null;
    }
    this.past.push(this.project);
    if (this.past.length > HISTORY_LIMIT) this.past.shift();
    this.future = [];
    this.lastChanged = new Set(result.report.changedSegments);
    if (result.made) this.pick(result.project, result.made);
    this.replace(result.project);
    const message = describe?.(result.report, result.project);
    if (message) toast(message);
    return result.report;
  }

  // Chọn ngay thứ vừa được tạo ra.
  pick(project, id) {
    if (findItem(project, id)?.kind === 'segments') Object.assign(this, { selectedId: id, itemId: null });
    else this.itemId = id;
  }

  // Xem trước khi đang kéo thanh trượt: hình đổi ngay nhưng chưa ghi vào lịch sử.
  peek(action) {
    this.settled ??= this.project;
    try {
      this.project = lightly(() => action(this.settled).project);
    } catch (error) {
      // Track đang khóa: hình đứng yên khi kéo, lý do hiện ra lúc thả tay.
      if (!(error instanceof EditError)) throw error;
      this.project = this.settled;
    }
    this.emit('peek');
  }

  endPeek() {
    if (this.settled) this.project = this.settled;
    this.settled = null;
  }

  replace(project) {
    this.project = project;
    if (!this.selected) this.selectedId = project.segments[0]?.id ?? null;
    if (!this.item) this.itemId = null;
    this.swapFrom = null;
    this.save();
    this.emit('project');
  }

  travel(from, to) {
    this.endPeek();
    if (!from.length) return;
    to.push(this.project);
    this.lastChanged = new Set();
    const project = structuredClone(from.pop());
    // Chế độ xem và vùng lặp không thuộc lịch sử sửa.
    project.settings.uiMode = this.project.settings.uiMode;
    project.settings.preview = this.project.settings.preview;
    refreshCacheStatus(project);
    this.replace(project);
  }

  undo() { this.travel(this.past, this.future); }
  redo() { this.travel(this.future, this.past); }

  // Đổi giữa hai luồng Auto và Manual. Mỗi luồng giữ dự án và lịch sử hoàn tác riêng.
  async switchTo(project) {
    this.endPeek();
    await this.flush();
    this.stash[this.project.mode] = { past: this.past, future: this.future };
    const { past = [], future = [] } = this.stash[project.mode] ?? {};
    Object.assign(this, {
      past, future, lastChanged: new Set(), itemId: null, tool: null, beatEdit: false, drawer: null, tab: null, exact: project.mode === 'manual',
    });
    this.replace(project);
    await this.flush();
  }

  // Mở dự án khác trong luồng đang đứng: lịch sử hoàn tác bắt đầu lại.
  open(project) {
    this.endPeek();
    Object.assign(this, { past: [], future: [], lastChanged: new Set(), selectedId: null, itemId: null, tool: null, tab: null, drawer: null, beatEdit: false });
    refreshCacheStatus(project);
    this.replace(project);
  }

  // Thay cả dự án (bỏ thay đổi trong ngăn kéo) thành một bước hoàn tác được.
  restore(project) {
    this.endPeek();
    this.past.push(this.project);
    this.future = [];
    this.lastChanged = new Set();
    const next = structuredClone(project);
    next.settings.uiMode = this.project.settings.uiMode;
    next.settings.preview.abLoop = next.id === this.project.id ? this.project.settings.preview.abLoop : null;
    refreshCacheStatus(next);
    this.replace(next);
  }

  set(values) {
    Object.assign(this, values);
    this.emit('view');
  }

  setSettings(change) {
    this.endPeek();
    this.project = structuredClone(this.project);
    change(this.project.settings);
    this.save();
    this.emit('view');
  }

  // Trạng thái cache phụ thuộc quyền watermark của máy nên phải tính lại khi quyền đổi.
  recheckCache() {
    this.endPeek();
    this.project = structuredClone(this.project);
    refreshCacheStatus(this.project);
    this.save();
    this.emit('project');
  }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 400);
  }

  async flush() {
    clearTimeout(this.timer);
    try {
      const { mode } = this.project;
      await dbPut('projects', mode, this.settled ?? this.project);
      await dbPut('projects', 'flow', mode);
      this.saveFailed = false;
    } catch {
      if (!this.saveFailed) toast('Trình duyệt này không cho lưu dự án. Thay đổi sẽ mất khi đóng trang.', true);
      this.saveFailed = true;
    }
  }
}
