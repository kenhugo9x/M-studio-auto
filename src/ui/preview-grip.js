// Chạm để chọn, kéo để dời, kéo góc hoặc chụm hai ngón để phóng và xoay ngay trên Preview.
import { setTransform, transformNow } from '../core/timeline/layer-tools.js';
import { el } from './dom.js';
import { warnings } from './report.js';

const SNAP = 0.015;
const MOVE_PX = 4;

export class PreviewGrip {
  constructor(stage, store, player) {
    this.store = store;
    this.player = player;
    this.canvas = player.canvas;
    this.touches = new Map();
    this.gesture = null;
    this.handle = el('i', { className: 'grip-handle', role: 'button', ariaLabel: 'Kéo để phóng và xoay' });
    this.frame = el('div', { id: 'grip', hidden: true }, this.handle);
    this.guides = [el('i', { className: 'guide x', hidden: true }), el('i', { className: 'guide y', hidden: true })];
    this.layer = el('div', { id: 'grip-layer' }, this.guides, this.frame);
    stage.append(this.layer);
    this.layer.onpointerdown = (e) => this.down(e);
    this.layer.onpointermove = (e) => this.move(e);
    this.layer.onpointerup = (e) => this.up(e);
    this.layer.onpointercancel = (e) => this.up(e);
    // Vẽ lại ngay sau mỗi khung hình, khi khung bao vừa được tính.
    player.addEventListener('time', () => this.update());
    new ResizeObserver(() => this.update()).observe(this.canvas);
  }

  get bounds() { return this.player.compositor.bounds; }

  // Thứ đang được điều khiển: lớp đang chọn, hoặc đoạn video khi mở bảng Vị trí.
  get targetId() {
    const { store } = this;
    const item = store.item;
    if (item && (item.kind === 'textAnimations' || item.kind === 'overlays')) return item.item.id;
    return store.tab === 'edit' && store.tool === 'transform' && !this.store.item ? store.selectedId : null;
  }

  // Từ điểm ảnh của canvas sang điểm ảnh màn hình.
  get unit() { return this.canvas.clientWidth / this.canvas.width; }

  update() {
    const box = this.bounds.get(this.targetId);
    Object.assign(this.layer.style, {
      left: `${this.canvas.offsetLeft}px`, top: `${this.canvas.offsetTop}px`, width: `${this.canvas.clientWidth}px`, height: `${this.canvas.clientHeight}px`,
    });
    this.frame.hidden = !box || this.player.playing;
    if (this.frame.hidden) return;
    const k = this.unit;
    Object.assign(this.frame.style, {
      left: `${(box.x - box.width / 2) * k}px`, top: `${(box.y - box.height / 2) * k}px`,
      width: `${box.width * k}px`, height: `${box.height * k}px`, transform: `rotate(${box.rotation}deg)`,
    });
  }

  point(e) {
    const area = this.canvas.getBoundingClientRect();
    return { x: ((e.clientX - area.left) / area.width) * this.canvas.width, y: ((e.clientY - area.top) / area.height) * this.canvas.height };
  }

  inside(box, { x, y }) {
    const turn = (-box.rotation * Math.PI) / 180;
    const [dx, dy] = [x - box.x, y - box.y];
    const slack = 10 / this.unit;
    return Math.abs(dx * Math.cos(turn) - dy * Math.sin(turn)) <= box.width / 2 + slack && Math.abs(dx * Math.sin(turn) + dy * Math.cos(turn)) <= box.height / 2 + slack;
  }

  hit(at) {
    const p = this.store.project;
    // Vẽ sau thì nằm trên, nên dò ngược từ lớp trên cùng.
    const layers = [...p.overlays, ...p.textAnimations].filter((l) => this.bounds.has(l.id)).reverse();
    const chosen = this.targetId;
    if (chosen && this.bounds.has(chosen) && this.inside(this.bounds.get(chosen), at)) return chosen;
    return layers.find((l) => this.inside(this.bounds.get(l.id), at))?.id ?? null;
  }

  down(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    this.player.pause();
    this.layer.setPointerCapture(e.pointerId);
    const at = this.point(e);
    this.touches.set(e.pointerId, at);
    const id = this.gesture?.id ?? (e.target === this.handle ? this.targetId : this.hit(at));
    if (this.touches.size === 1) {
      this.gesture = { id, start: at, from: { x: e.clientX, y: e.clientY }, mode: e.target === this.handle ? 'scale' : 'move', moved: false, values: null };
    } else if (this.touches.size === 2 && id) Object.assign(this.gesture, { mode: 'pinch', pair: [...this.touches.values()], moved: true });
    if (id) this.gesture.origin = transformNow(this.store.settled ?? this.store.project, id, this.player.time);
  }

  move(e) {
    const { gesture } = this;
    if (!gesture || !this.touches.has(e.pointerId)) return;
    const at = this.point(e);
    this.touches.set(e.pointerId, at);
    if (!gesture.id) return;
    if (!gesture.moved && Math.hypot(e.clientX - gesture.from.x, e.clientY - gesture.from.y) < MOVE_PX) return;
    gesture.moved = true;
    const { origin } = gesture;
    const { width, height } = this.canvas;
    if (gesture.mode === 'move') {
      let x = origin.x + (at.x - gesture.start.x) / width;
      let y = origin.y + (at.y - gesture.start.y) / height;
      const centred = [Math.abs(x - 0.5) < SNAP, Math.abs(y - 0.5) < SNAP];
      if (centred[0]) x = 0.5;
      if (centred[1]) y = 0.5;
      this.guides.forEach((g, i) => { g.hidden = !centred[i]; });
      gesture.values = { 'position.x': x, 'position.y': y };
    } else {
      const centre = { x: origin.x * width, y: origin.y * height };
      const [a, b] = gesture.mode === 'pinch' ? gesture.pair : [centre, gesture.start];
      const [c, d] = gesture.mode === 'pinch' ? [...this.touches.values()] : [centre, at];
      if (!d) return;
      const scale = Math.hypot(d.x - c.x, d.y - c.y) / Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
      let rotation = origin.rotation + ((Math.atan2(d.y - c.y, d.x - c.x) - Math.atan2(b.y - a.y, b.x - a.x)) * 180) / Math.PI;
      rotation = ((((rotation + 180) % 360) + 360) % 360) - 180;
      if (Math.abs(rotation) < 3) rotation = 0;
      gesture.values = { scale: Math.min(10, Math.max(0.05, origin.scale * scale)), rotation };
    }
    const { id, values } = gesture;
    this.store.peek((p) => setTransform(p, id, this.player.time, values));
  }

  up(e) {
    if (!this.touches.delete(e.pointerId) || !this.gesture) return;
    if (this.touches.size) return;
    const { id, moved, values, start } = this.gesture;
    this.gesture = null;
    for (const guide of this.guides) guide.hidden = true;
    if (moved && values && e.type !== 'pointercancel') {
      this.store.edit((p) => setTransform(p, id, this.player.time, values), warnings);
      return;
    }
    if (moved) {
      this.store.endPeek();
      this.store.set({});
      this.player.draw();
      return;
    }
    const picked = this.hit(start);
    const { store } = this;
    if (picked && picked !== store.selectedId) store.set({ itemId: picked, tab: store.project.textAnimations.some((t) => t.id === picked) ? 'text' : 'layer', tool: store.itemId === picked ? store.tool : null, drawer: null });
    else if (!picked && store.itemId) store.set({ itemId: null, tool: null, tab: ['layer', 'text'].includes(store.tab) ? null : store.tab });
  }
}
