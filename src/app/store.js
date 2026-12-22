// Trạng thái duy nhất của app: dự án, lựa chọn, hoàn tác và tự lưu.
import { EditError } from '../core/timeline/time.js';
import { refreshCacheStatus } from '../core/cache/hash.js';
import { dbPut } from '../storage/db.js';
import { toast } from '../ui/dom.js';

const HISTORY_LIMIT = 50;

export class Store extends EventTarget {
  constructor(project) {
    super();
    this.project = project;
    this.selectedId = project.segments[0].id;
    this.tab = 'edit';
    this.exact = false;
    this.swapFrom = null;
    this.lastChanged = new Set();
    this.past = [];
    this.future = [];
  }

  get selected() {
    return this.project.segments.find((s) => s.id === this.selectedId) ?? null;
  }

  emit(kind) {
    this.dispatchEvent(new CustomEvent('change', { detail: kind }));
  }

  // Chạy một thao tác sửa. `describe` nhận báo cáo và trả về câu thông báo.
  edit(action, describe) {
    let result;
    this.endPeek();
    try {
      result = action(this.project);
    } catch (error) {
      if (!(error instanceof EditError)) throw error;
      toast(error.message, true);
      return null;
    }
    this.past.push(this.project);
    if (this.past.length > HISTORY_LIMIT) this.past.shift();
    this.future = [];
    this.lastChanged = new Set(result.report.changedSegments);
    this.replace(result.project);
    if (describe) toast(describe(result.report, result.project));
    return result.report;
  }

  // Xem trước khi đang kéo thanh trượt: hình đổi ngay nhưng chưa ghi vào lịch sử.
  peek(action) {
    this.settled ??= this.project;
    this.project = action(this.settled).project;
    this.emit('peek');
  }

  endPeek() {
    if (this.settled) this.project = this.settled;
    this.settled = null;
  }

  replace(project) {
    this.project = project;
    if (!this.selected) this.selectedId = project.segments[0].id;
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

  // Mở dự án khác: lịch sử cũ không còn áp dụng.
  load(project) {
    this.past = [];
    this.future = [];
    this.lastChanged = new Set();
    this.replace(project);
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
      await dbPut('projects', 'current', this.project);
      this.saveFailed = false;
    } catch {
      if (!this.saveFailed) toast('Trình duyệt này không cho lưu dự án. Thay đổi sẽ mất khi đóng trang.', true);
      this.saveFailed = true;
    }
  }
}
