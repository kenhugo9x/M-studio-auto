// Timeline: chạm để chọn, kéo mép để đổi độ dài, giữ rồi kéo để hoán đổi hai đoạn.
import { resizeSegment, snappedEnd, swapSegments } from '../../core/timeline/edit.js';
import { duration, mediaOf, snapFrame, totalDuration } from '../../core/timeline/time.js';
import { EFFECTS } from '../../render/effect-spec.js';
import { thumbnail } from '../../media/thumbs.js';
import { el, formatLength, formatOffset, formatTime, icon } from '../dom.js';
import { describe } from '../report.js';

const PAD = 14;
const HOLD_MS = 280;
const MOVE_PX = 6;

export class Timeline {
  constructor(root, store, player) {
    this.store = store;
    this.player = player;
    this.pps = 0;
    this.drag = null;
    this.modeSnap = el('button', { type: 'button', textContent: 'Bám beat', onclick: () => store.set({ exact: false }) });
    this.modeExact = el('button', { type: 'button', textContent: 'Chính xác', onclick: () => store.set({ exact: true }) });
    const zoom = (name, label, factor) =>
      el('button', { type: 'button', className: 'icon', ariaLabel: label, onclick: () => this.zoom(factor) }, icon(name));
    this.hintText = el('span');
    this.hint = el('div', { id: 'tl-hint', hidden: true }, this.hintText,
      el('button', { type: 'button', textContent: 'Hủy', onclick: () => store.set({ swapFrom: null }) }));
    this.scroll = el('div', { id: 'tl-scroll' });
    root.append(
      el('div', { id: 'tl-tools' },
        el('div', { className: 'switch', role: 'group', ariaLabel: 'Cách cắt' }, this.modeSnap, this.modeExact),
        zoom('minus', 'Thu nhỏ timeline', 1 / 1.5), zoom('plus', 'Phóng to timeline', 1.5)),
      this.hint, this.scroll,
    );
    // Khi đang giữ một đoạn, chặn trình duyệt cuộn ngang.
    this.scroll.addEventListener('touchmove', (e) => { if (this.drag?.active) e.preventDefault(); }, { passive: false });
    this.scroll.addEventListener('contextmenu', (e) => e.preventDefault());
    player.addEventListener('time', () => this.movePlayhead());
    new ResizeObserver(() => { if (!this.pps && this.scroll.clientWidth) this.render(); }).observe(this.scroll);
    this.render();
  }

  get project() { return this.store.project; }
  x(sec) { return PAD + sec * this.pps; }
  secAt(clientX) { return (clientX - this.body.getBoundingClientRect().left - PAD) / this.pps; }

  zoom(factor) {
    const fit = (this.scroll.clientWidth - PAD * 2) / totalDuration(this.project);
    const center = this.player.time;
    this.pps = Math.min(400, Math.max(Math.min(fit, 24), this.pps * factor));
    this.render();
    this.scroll.scrollLeft = this.x(center) - this.scroll.clientWidth / 2;
  }

  render() {
    if (!this.scroll.clientWidth) return;
    const p = this.project;
    const total = totalDuration(p);
    if (!this.pps) this.pps = Math.max(30, (this.scroll.clientWidth - PAD * 2) / total);
    this.modeSnap.setAttribute('aria-pressed', !this.store.exact);
    this.modeExact.setAttribute('aria-pressed', this.store.exact);
    const from = p.segments.find((s) => s.id === this.store.swapFrom);
    this.hint.hidden = !from;
    if (from) this.hintText.textContent = `Chạm vào đoạn muốn đổi chỗ với ${from.name}`;

    const left = this.scroll.scrollLeft;
    this.body = el('div', { id: 'tl-body', style: { width: `${PAD * 2 + total * this.pps}px` } });
    this.body.append(this.ruler(total));
    const pro = p.settings.uiMode === 'pro';
    for (const track of [...p.tracks].sort((a, b) => a.order - b.order)) {
      if (track.type === 'video') this.body.append(this.videoTrack());
      else if (pro || track.itemIds.length) this.body.append(this.layerTrack(track));
    }
    const loop = p.settings.preview.abLoop;
    if (loop) {
      this.body.append(el('div', { id: 'tl-loop', style: { left: `${this.x(loop.startSec)}px`, width: `${(loop.endSec - loop.startSec) * this.pps}px` } }));
    }
    this.playhead = el('div', { id: 'tl-playhead' });
    this.body.append(this.playhead);
    this.scroll.replaceChildren(this.body);
    this.scroll.scrollLeft = left;
    this.movePlayhead();
  }

  ruler(total) {
    const ruler = el('div', { id: 'tl-ruler' });
    const p = this.project;
    const gap = p.beatMarkers.length > 1 ? (p.beatMarkers[1].timeSec - p.beatMarkers[0].timeSec) * this.pps : 0;
    for (const beat of p.beatMarkers) {
      if (beat.timeSec > total + 1e-6) break;
      if (!beat.isDownbeat && gap < 7) continue;
      ruler.append(el('i', { className: beat.isDownbeat ? 'tick down' : 'tick', style: { left: `${this.x(beat.timeSec)}px` } }));
    }
    const step = [1, 2, 5, 10, 15, 30, 60].find((s) => s * this.pps >= 52) ?? 60;
    for (let t = 0; t < total; t += step) {
      ruler.append(el('span', { className: 'tick-label', style: { left: `${this.x(t)}px` }, textContent: formatTime(t).replace(/\.0$/, '') }));
    }
    const scrub = (e) => this.player.seek(this.secAt(e.clientX));
    ruler.onpointerdown = (e) => {
      ruler.setPointerCapture(e.pointerId);
      this.player.pause();
      scrub(e);
      ruler.onpointermove = scrub;
    };
    ruler.onpointerup = ruler.onpointercancel = () => { ruler.onpointermove = null; };
    return ruler;
  }

  videoTrack() {
    const p = this.project;
    const { selectedId, swapFrom, lastChanged } = this.store;
    const row = el('div', { className: 'track video' });
    const group = p.segments.find((s) => s.id === swapFrom)?.swapGroup;
    this.nodes = new Map();
    p.segments.forEach((seg, i) => {
      const off = i > 0 && seg.lockSync && seg.syncOffsetSec !== 0;
      const classes = ['seg', seg.id === selectedId && 'selected', off && 'off', lastChanged.has(seg.id) && 'changed',
        group && seg.id !== swapFrom && seg.swapGroup === group && 'suggest'].filter(Boolean).join(' ');
      const length = duration(seg);
      const node = el('button', {
        type: 'button', className: classes,
        ariaLabel: `${seg.name}, dài ${formatLength(length)}${off ? `, lệch nhịp ${formatOffset(seg.syncOffsetSec)}` : ''}`,
        style: { left: `${this.x(seg.timeRange.startSec) + 1}px`, width: `${Math.max(4, length * this.pps - 2)}px` },
      }, el('span', { textContent: seg.name }),
      el('span', { className: off ? 'len warn' : 'len', textContent: off ? `lệch ${formatOffset(seg.syncOffsetSec)}` : formatLength(length) }));
      const media = mediaOf(p, seg.source.mediaId);
      thumbnail(media, seg.source.inSec).then((url) => { if (url) node.style.backgroundImage = `url(${url})`; });
      node.onclick = (e) => { if (e.detail === 0) this.tap(seg.id); };
      node.onpointerdown = (e) => this.grab(e, seg, node);
      this.nodes.set(seg.id, node);
      row.append(node);
    });
    for (const t of p.transitions) {
      if (!t.fromSegmentId || !t.toSegmentId || t.durationSec === 0) continue;
      const at = p.segments.find((s) => s.id === t.toSegmentId).timeRange.startSec;
      row.append(el('i', { className: 'cut', style: { left: `${this.x(at)}px` } }));
    }
    const selected = this.store.selected;
    if (selected && !swapFrom) {
      const handle = el('div', {
        className: 'handle', role: 'slider', tabIndex: 0, ariaLabel: `Kéo để đổi độ dài ${selected.name}`,
        ariaValueNow: duration(selected), ariaValueMin: 0.1, ariaValueMax: p.settings.maxDurationSec,
        style: { left: `${this.x(selected.timeRange.endSec)}px` },
      });
      handle.onpointerdown = (e) => this.resize(e, selected, handle);
      handle.onkeydown = (e) => this.nudge(e, selected);
      row.append(handle);
    }
    return row;
  }

  layerTrack(track) {
    const p = this.project;
    const row = el('div', { className: 'track', title: track.name });
    const items = [...p.textAnimations, ...p.overlays, ...p.effects, ...p.audioClips];
    const grouped = new Set();
    for (const id of track.itemIds) {
      const item = items.find((x) => x.id === id);
      // Các hiệu ứng phủ cả đoạn trùng khít nhau nên gộp thành một thanh ghi đủ tên.
      const isFull = (x) => x.segmentId === item.segmentId && x.timeRange.endSec - x.timeRange.startSec >= 599;
      const stack = track.type === 'effect' && isFull(item) ? p.effects.filter(isFull) : null;
      if (stack && grouped.has(item.segmentId)) continue;
      if (stack) grouped.add(item.segmentId);
      const owner = p.segments.find((s) => s.id === item.segmentId);
      const base = owner?.timeRange.startSec ?? 0;
      const from = base + Math.max(owner ? 0 : -Infinity, item.timeRange.startSec);
      const to = Math.min(owner?.timeRange.endSec ?? totalDuration(p), base + item.timeRange.endSec);
      if (to <= from) continue;
      const label = stack?.map((x) => EFFECTS[x.type].name).join(', ') ?? item.text ?? EFFECTS[item.type]?.name ?? mediaOf(p, item.mediaId)?.name ?? track.name;
      row.append(el('div', {
        className: `clip ${track.type}`, textContent: label,
        style: { left: `${this.x(from)}px`, width: `${(to - from) * this.pps - 1}px` },
      }));
    }
    if (!row.childElementCount) row.append(el('span', { className: 'none', textContent: `${track.name}: trống` }));
    return row;
  }

  tap(id) {
    const { swapFrom } = this.store;
    if (swapFrom) {
      if (swapFrom === id) this.store.set({ swapFrom: null });
      else this.swap(swapFrom, id);
      return;
    }
    const seg = this.project.segments.find((s) => s.id === id);
    const { startSec, endSec } = seg.timeRange;
    if (!this.player.playing && (this.player.time < startSec || this.player.time >= endSec)) this.player.seek(startSec);
    this.store.set({ selectedId: id, tab: this.store.tab === 'audio' || this.store.tab === 'export' ? 'edit' : this.store.tab });
  }

  swap(a, b) {
    this.store.edit((p) => swapSegments(p, a, b), describe);
  }

  grab(e, seg, node) {
    if (e.button !== 0 || this.drag) return;
    const startX = e.clientX;
    const drag = { active: false, target: null };
    this.drag = drag;
    const lift = () => {
      drag.active = true;
      node.setPointerCapture(e.pointerId);
      node.classList.add('lifted');
      navigator.vibrate?.(15);
    };
    if (e.pointerType !== 'mouse') drag.timer = setTimeout(lift, HOLD_MS);
    node.onpointermove = (m) => {
      const dx = m.clientX - startX;
      if (!drag.active) {
        if (Math.abs(dx) < MOVE_PX) return;
        drag.moved = true;
        if (e.pointerType === 'mouse') lift();
        else { clearTimeout(drag.timer); return; }
      }
      node.style.transform = `translateX(${dx}px)`;
      this.edgeScroll(m.clientX);
      const at = this.secAt(m.clientX);
      const over = this.project.segments.find((s) => at >= s.timeRange.startSec && at < s.timeRange.endSec);
      const target = over && over.id !== seg.id ? over.id : null;
      if (target !== drag.target) {
        this.nodes.get(drag.target)?.classList.remove('target');
        this.nodes.get(target)?.classList.add('target');
        drag.target = target;
      }
    };
    const finish = (cancelled) => {
      clearTimeout(drag.timer);
      node.onpointermove = node.onpointerup = node.onpointercancel = null;
      this.drag = null;
      if (cancelled) { if (drag.active) this.render(); return; }
      if (!drag.active) { if (!drag.moved) this.tap(seg.id); return; }
      if (drag.target) this.swap(seg.id, drag.target);
      else this.render();
    };
    node.onpointerup = () => finish(false);
    node.onpointercancel = () => finish(true);
  }

  resize(e, seg, handle) {
    if (e.button !== 0) return;
    e.preventDefault();
    this.player.pause();
    handle.setPointerCapture(e.pointerId);
    const offset = this.secAt(e.clientX) - seg.timeRange.endSec;
    const min = seg.timeRange.startSec + this.project.settings.ripple.minSegmentSec;
    const label = el('b');
    const ghost = el('div', { id: 'tl-ghost', hidden: true }, label);
    this.body.append(ghost);
    this.drag = { active: true };
    let end = null;
    handle.onpointermove = (m) => {
      this.edgeScroll(m.clientX);
      const raw = Math.max(min, snapFrame(this.project, this.secAt(m.clientX) - offset));
      end = this.store.exact ? raw : snappedEnd(this.project, seg.id, raw);
      ghost.hidden = false;
      ghost.style.left = `${this.x(end)}px`;
      ghost.classList.toggle('flip', this.x(end) - this.scroll.scrollLeft > this.scroll.clientWidth - 110);
      handle.style.left = `${this.x(raw)}px`;
      label.textContent = formatLength(end - seg.timeRange.startSec);
    };
    const finish = (commit) => {
      handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
      this.drag = null;
      ghost.remove();
      const moved = end !== null && Math.abs(end - seg.timeRange.endSec) > 1e-6;
      if (!commit || !moved || !this.applyLength(seg, end - seg.timeRange.startSec)) this.render();
    };
    handle.onpointerup = () => finish(true);
    handle.onpointercancel = () => finish(false);
  }

  nudge(e, seg) {
    const direction = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!direction) return;
    e.preventDefault();
    e.stopPropagation();
    const p = this.project;
    let end = seg.timeRange.endSec + direction / p.settings.fps;
    if (!this.store.exact) {
      const ends = p.beatMarkers.map((b) => snapFrame(p, b.timeSec));
      const now = seg.timeRange.endSec;
      end = direction > 0 ? ends.find((t) => t > now + 1e-6) : ends.findLast((t) => t < now - 1e-6 && t > seg.timeRange.startSec + 0.1);
      if (end === undefined) return;
    }
    this.applyLength(seg, end - seg.timeRange.startSec);
    this.scroll.querySelector('.handle')?.focus();
  }

  applyLength(seg, length) {
    const { exact } = this.store;
    return this.store.edit((p) => resizeSegment(p, seg.id, length, { exact }), describe);
  }

  edgeScroll(clientX) {
    const box = this.scroll.getBoundingClientRect();
    if (clientX > box.right - 32) this.scroll.scrollLeft += 8;
    else if (clientX < box.left + 32) this.scroll.scrollLeft -= 8;
  }

  movePlayhead() {
    if (!this.playhead) return;
    const x = this.x(this.player.time);
    this.playhead.style.left = `${x}px`;
    if (!this.player.playing) return;
    const { scrollLeft, clientWidth } = this.scroll;
    if (x > scrollLeft + clientWidth - 30 || x < scrollLeft) this.scroll.scrollLeft = x - 40;
  }
}
