// Ngăn kéo nửa dưới màn hình cho Templates, Hiệu ứng, Màu và chất lượng. Trên điện thoại cao từ 700px, Preview và timeline thu gọn vẫn nằm phía trên; máy thấp hơn thì chỉ còn Preview.
import { $, el, icon, toast } from './dom.js';
import { effectsDrawer } from './drawers/effects.js';
import { lookDrawer } from './drawers/look.js';
import { templatesDrawer } from './drawers/templates.js';

const KINDS = { effects: effectsDrawer, look: lookDrawer, templates: templatesDrawer };
const LOW = 0.34;
const HIGH = 0.62;
const DEFAULT = 0.42;
// Chỗ tối thiểu giữ cho thanh trên, Preview và hàng phát, tính bằng điểm ảnh.
const KEEP_PX = 250;
// Máy đủ cao thì giữ thêm chỗ cho timeline thu gọn. Khớp với mốc 700px trong layout.css.
const TIMELINE_PX = 100;

export class Drawer {
  constructor(context) {
    this.context = context;
    this.store = context.store;
    window.addEventListener('resize', () => { if (this.store.drawer) this.resize(this.height); });
    this.height = DEFAULT;
    this.pages = {};
    this.shown = null;
    this.handle = el('div', { className: 'drawer-handle', role: 'separator', tabIndex: 0, ariaLabel: 'Kéo để đổi chiều cao ngăn' });
    this.title = el('h2');
    this.query = '';
    this.search = el('input', { id: 'drawer-search', type: 'search', autocomplete: 'off', ariaLabel: 'Tìm hiệu ứng', placeholder: 'Tìm hiệu ứng', oninput: () => { this.query = this.search.value; this.render(); } });
    this.finder = el('label', { className: 'finder' }, icon('search'), this.search);
    this.tabs = el('div', { className: 'drawer-tabs', role: 'tablist', ariaLabel: 'Phân loại' });
    this.strip = el('div', { className: 'quick' });
    this.body = el('div', { className: 'drawer-body' });
    this.root = $('drawer');
    this.root.append(this.handle,
      el('div', { className: 'drawer-head' },
        el('button', { type: 'button', id: 'drawer-cancel', className: 'icon', ariaLabel: 'Đóng, bỏ thay đổi vừa làm trong ngăn', onclick: () => this.cancel() }, icon('close')),
        this.title, this.finder,
        el('button', { type: 'button', id: 'drawer-done', className: 'icon gold', ariaLabel: 'Hoàn tất', onclick: () => this.close() }, icon('check'))),
      this.tabs, this.strip, this.body);
    this.handle.onpointerdown = (e) => this.drag(e);
    this.handle.onkeydown = (e) => {
      const step = { ArrowUp: 0.05, ArrowDown: -0.05 }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      this.resize(this.height + step);
    };
  }

  open(kind, page) {
    if (page) this.pages[kind] = page;
    // Nhớ dự án lúc mở để nút ✕ trả lại được.
    if (this.store.drawer !== kind) this.before = this.store.project;
    this.store.set({ drawer: kind });
  }

  close() { this.store.set({ drawer: null }); }

  cancel() {
    const { before, store } = this;
    this.close();
    if (!before || before === store.project || before.id !== store.project.id || before.revision === store.project.revision) return;
    store.restore(before);
    toast('Đã bỏ các thay đổi vừa làm trong ngăn. Bấm Hoàn tác nếu muốn lấy lại.');
  }

  resize(share) {
    this.height = Math.min(HIGH, Math.max(LOW, share));
    const room = ($('app').offsetHeight - KEEP_PX - (window.innerHeight >= 700 && window.innerWidth < 900 ? TIMELINE_PX : 0)) / window.innerHeight;
    $('app').style.setProperty('--drawer', `${Math.round(Math.max(0.25, Math.min(this.height, room)) * 100)}dvh`);
  }

  drag(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    this.handle.setPointerCapture(e.pointerId);
    const from = { y: e.clientY, height: this.height };
    let share = from.height;
    this.handle.onpointermove = (m) => {
      share = from.height - (m.clientY - from.y) / window.innerHeight;
      this.resize(share);
    };
    this.handle.onpointerup = this.handle.onpointercancel = () => {
      this.handle.onpointermove = this.handle.onpointerup = this.handle.onpointercancel = null;
      // Vuốt hẳn xuống dưới là đóng, giữ lại những gì đã chọn.
      if (share < LOW - 0.08) {
        this.resize(DEFAULT);
        this.close();
      }
    };
  }

  render() {
    const kind = this.store.drawer;
    $('app').classList.toggle('drawer-open', Boolean(kind));
    this.root.hidden = !kind;
    if (!kind) {
      this.shown = null;
      this.query = this.search.value = '';
      return;
    }
    this.resize(this.height);
    const go = (next) => {
      this.pages[kind] = next;
      this.query = this.search.value = '';
      this.render();
    };
    const { title, pages, page, content, strip, search } = KINDS[kind](this.context, this.pages[kind], go, this.query);
    this.pages[kind] = page;
    this.title.textContent = title;
    this.title.hidden = Boolean(search);
    this.finder.hidden = !search;
    const key = `${kind}/${page}/${this.query}`;
    const top = this.shown === key ? this.body.scrollTop : 0;
    const left = this.tabs.scrollLeft;
    this.tabs.replaceChildren(...pages.map(([id, name]) => {
      const tab = el('button', { type: 'button', role: 'tab', id: `page-${id}`, textContent: name, onclick: () => go(id) });
      tab.setAttribute('aria-selected', id === page && !this.query);
      return tab;
    }));
    this.tabs.scrollLeft = left;
    this.strip.hidden = !strip;
    this.strip.replaceChildren(...(strip ?? []));
    this.body.replaceChildren(...content().flat().filter(Boolean));
    this.body.scrollTop = top;
    if (this.shown === key) return;
    this.shown = key;
    this.body.classList.remove('enter');
    void this.body.offsetWidth;
    this.body.classList.add('enter');
    const active = this.tabs.querySelector('[aria-selected="true"]');
    if (active) this.tabs.scrollTo({ left: active.offsetLeft - (this.tabs.clientWidth - active.offsetWidth) / 2, behavior: 'smooth' });
  }
}
