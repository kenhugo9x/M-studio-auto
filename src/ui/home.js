// Trang chủ: tạo mới theo hai luồng và danh sách dự án. Editor nằm phía sau, chỉ hiện khi đã chọn dự án.
import { totalDuration, mediaOf } from '../core/timeline/time.js';
import { thumbnail } from '../media/thumbs.js';
import { drafts, removeDraft, renameDraft } from '../storage/device.js';
import { onHold } from './about.js';
import { ask } from './confirm.js';
import { $, el, formatLength, icon, toast } from './dom.js';
import { filePicker } from './media-pick.js';
import { mineGrid, packGrid } from './drawers/templates.js';
import { importButton } from './my-templates.js';
import { openSheet } from './sheet.js';

const FLOW_NAMES = { auto: 'Auto', manual: 'Manual' };
const dateOf = (iso) => new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export class Home {
  constructor(context) {
    this.context = context;
    this.root = $('home');
    this.page = 'edit';
    // Các dự án đang được đánh dấu để xóa; null là không ở chế độ chọn.
    this.picks = null;
    window.addEventListener('popstate', () => this.back());
    this.show();
  }

  get visible() { return !this.root.hidden; }

  show() {
    this.context.player.pause();
    this.context.store.flush();
    this.root.hidden = false;
    this.picks = null;
    this.page = 'edit';
    $('app').inert = true;
    this.render();
  }

  // Nút quay lại của Android đưa về Trang chủ thay vì thoát app.
  enter() {
    this.root.hidden = true;
    $('app').inert = false;
    if (!history.state?.editor) history.pushState({ editor: true }, '');
  }

  leave() {
    this.context.store.set({ tab: null, tool: null, drawer: null, itemId: null });
    if (history.state?.editor) history.back();
    else this.show();
  }

  back() {
    const { store } = this.context;
    if (this.visible) return;
    if ($('app').classList.contains('full')) {
      history.pushState({ editor: true }, '');
      this.context.setFull(false);
      return;
    }
    if (!store.drawer && !store.tab) {
      store.set({ itemId: null });
      this.show();
      return;
    }
    // Đang ở ngăn kéo hoặc tầng công cụ thì lùi một tầng.
    history.pushState({ editor: true }, '');
    if (store.drawer) store.set({ drawer: null });
    else if (store.tool) store.set({ tool: null });
    else store.set({ tab: null, itemId: null });
  }

  render() {
    const { context } = this;
    const nav = (id, name, glyph, onclick) => {
      const node = el('button', { type: 'button', id: `nav-${id}`, onclick }, icon(glyph), el('span', { textContent: name }));
      node.setAttribute('aria-pressed', this.page === id);
      return node;
    };
    const turn = (page) => () => {
      Object.assign(this, { page, picks: null });
      this.render();
      this.root.querySelector('.home-body').scrollTop = 0;
    };
    this.root.replaceChildren(
      el('header', {},
        onHold(el('img', { src: 'assets/icons/mark-192.png', width: 40, height: 40, alt: '' }), () => context.showAbout({ ownerForm: true })),
        el('h1', { className: 'wordmark' }, el('span', { className: 'silver', textContent: 'M-STUDIO' }), ' ', el('span', { className: 'gold', textContent: 'AUTO' }))),
      el('div', { className: 'home-body' }, el('div', {}, this.page === 'packs' ? this.packs() : this.projects())),
      this.picks
        ? el('nav', { className: 'picking' },
          el('button', { type: 'button', textContent: 'Hủy', onclick: () => { this.picks = null; this.render(); } }),
          el('button', { type: 'button', id: 'pick-all', textContent: 'Chọn hết', onclick: () => { this.picks = new Set(this.entries().map((e) => e.id)); this.render(); } }),
          el('button', { type: 'button', id: 'pick-delete', className: 'danger', disabled: !this.picks.size, textContent: `Xóa ${this.picks.size || ''} dự án`.replace('  ', ' '), onclick: () => this.dropPicked() }))
        : el('nav', {}, nav('edit', 'Chỉnh sửa', 'edit', turn('edit')), nav('packs', 'Templates', 'grid', turn('packs')), nav('about', 'Giới thiệu', 'person', () => context.showAbout())));
  }

  // Dự án đang dựng của hai luồng, rồi tới bản nháp và dự án đã cất.
  entries() {
    return [
      ...this.context.currentProjects().filter((p) => p.segments.length).map((p) => ({ id: `project-${p.mode}`, p, at: p.updatedAt, tag: 'Đang dựng', record: null })),
      ...drafts().map((d) => ({ id: d.id, p: d.project, at: d.savedAt, tag: d.parked ? null : 'Bản nháp', record: d })),
    ];
  }

  projects() {
    const { context } = this;
    const card = (id, name, note, glyph, onclick) => el('button', { type: 'button', id, className: 'start', onclick }, icon(glyph), el('b', { textContent: name }), el('small', { textContent: note }));
    const face = (name, glyph) => [el('i', {}, icon(glyph)), el('span', { textContent: name })];
    const tile = (id, name, glyph, onclick) => el('button', { type: 'button', id, onclick }, face(name, glyph));
    const list = this.entries();
    return [
      el('div', { className: 'starts' },
        card('new-auto', '1-Tap Auto', 'Chọn video, nhạc là xong', 'vfx', () => context.showAuto(null, { fresh: true })),
        card('new-manual', 'Manual', 'Tự dựng', 'edit', () => context.newManual())),
      el('div', { className: 'tiles' },
        tile('home-templates', '12 gói Templates', 'grid', () => { this.page = 'packs'; this.render(); }),
        tile('new-wide', 'Video ngang 16:9', 'wide', () => context.newManual('16:9')),
        tile('new-square', 'Video vuông 1:1', 'square', () => context.newManual('1:1')),
        filePicker(face('Mở tệp dự án', 'folder'), 'application/json,.json', false, ([file]) => this.openFile(file)),
        context.installPrompt() && tile('home-install', 'Cài lên máy', 'download', () => context.installPrompt().prompt())),
      el('div', { className: 'list-head' }, el('h2', { textContent: 'Dự án' }),
        list.length > 0 && !this.picks && el('button', { type: 'button', id: 'pick-open', className: 'icon', ariaLabel: 'Chọn nhiều dự án để xóa', onclick: () => { this.picks = new Set(); this.render(); } }, icon('picks'))),
      list.length ? el('ul', { className: 'projects' }, list.map((e) => this.entry(e)))
        : el('p', { className: 'nothing-yet' }, icon('edit'), 'Dự án của bạn sẽ nằm ở đây.', el('br'), 'Chọn Auto hoặc Manual để bắt đầu.'),
    ];
  }

  packs() {
    const { context } = this;
    const start = (pack) => context.showAuto(pack, { fresh: true });
    const refresh = () => this.render();
    return [packGrid(context.templates, null, start), el('div', { className: 'list-head' }, el('h2', { textContent: 'Template của tôi' }), importButton(context, refresh)), mineGrid(context, null, start, refresh)];
  }

  entry({ id, p, at, tag, record }) {
    const shot = el('i', { className: 'shot-mini' });
    const [first] = p.segments;
    if (first) thumbnail(mediaOf(p, first.source.mediaId), first.source.inSec).then((url) => { if (url) shot.style.backgroundImage = `url(${url})`; });
    const open = () => {
      if (!this.picks) return record ? this.openSaved(record) : this.context.enterFlow(p.mode);
      if (!this.picks.delete(id)) this.picks.add(id);
      return this.render();
    };
    const main = el('button', { type: 'button', id, className: 'project', onclick: open }, shot,
      el('span', {}, el('b', { textContent: p.name }), el('small', { textContent: `${FLOW_NAMES[p.mode]} · ${formatLength(totalDuration(p))} · ${dateOf(at)}` }), tag && el('em', { textContent: tag })),
      this.picks && el('i', { className: 'pick' }, this.picks.has(id) && icon('check')));
    if (this.picks) main.setAttribute('aria-pressed', this.picks.has(id));
    return el('li', {}, main, !this.picks && el('button', { type: 'button', className: 'icon', ariaLabel: `Tùy chọn cho ${p.name}`, onclick: () => this.menu(p, record) }, icon('more')));
  }

  async dropPicked() {
    const list = this.entries().filter((e) => this.picks.has(e.id));
    const yes = await ask({ title: `Xóa ${list.length} dự án?`, text: 'Không lấy lại được sau khi xóa. Video, ảnh gốc trong máy không bị đụng tới.', choices: [['yes', `Xóa ${list.length} dự án`, 'danger'], [null, 'Hủy']] });
    if (!yes) return;
    for (const { p, record } of list) {
      if (record) await removeDraft(record.id);
      else await this.context.clearProject(p.mode, { sure: true });
    }
    this.picks = null;
    this.render();
  }

  menu(p, record) {
    const name = el('input', { id: 'project-name', maxLength: 80, required: true, value: p.name, autocomplete: 'off' });
    const save = async (e) => {
      e.preventDefault();
      const value = name.value.trim();
      if (!value) return;
      if (record) await renameDraft(record.id, value);
      else await this.context.renameCurrent(p.mode, value);
      sheet.close();
      this.render();
    };
    const drop = async () => {
      sheet.close();
      if (!record) {
        if (await this.context.clearProject(p.mode)) this.render();
        return;
      }
      const yes = await ask({ title: `Xóa "${p.name}"?`, text: 'Không lấy lại được sau khi xóa.', choices: [['yes', 'Xóa dự án', 'danger'], [null, 'Hủy']] });
      if (!yes) return;
      await removeDraft(record.id);
      this.render();
    };
    const sheet = openSheet('Dự án', [el('form', { onsubmit: save }, el('label', {}, 'Tên', name),
      el('div', { className: 'row' }, el('button', { type: 'submit', className: 'primary', textContent: 'Lưu tên' }), el('button', { type: 'button', id: 'project-delete', className: 'danger', textContent: 'Xóa dự án', onclick: drop })))], { id: 'project-sheet' });
  }

  async openSaved(record) {
    if (await this.context.openProject(structuredClone(record.project))) {
      // Dự án tạm cất đã trở lại thành dự án đang dựng; bản nháp thì vẫn nằm lại trong danh sách.
      if (record.parked) await removeDraft(record.id);
    }
  }

  async openFile(file) {
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      toast('Tệp này không phải JSON hợp lệ.', true);
      return;
    }
    await this.context.openProject(data);
  }
}
