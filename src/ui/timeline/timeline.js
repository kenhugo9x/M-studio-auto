// Timeline: đầu phát đứng yên giữa màn hình, các track trượt bên dưới. Chạm để chọn, kéo mép để đổi độ dài, giữ rồi kéo để dời.
// Luồng Auto đổi chỗ hai đoạn theo ô nhịp; luồng Manual chèn đoạn vào vị trí mới.
import { moveBeat, softSnap } from '../../core/timeline/beat-tools.js';
import { moveSegment, trimHead } from '../../core/timeline/clip-tools.js';
import { resizeSegment, snappedEnd, swapSegments } from '../../core/timeline/edit.js';
import { keyTimes, moveItem, spanOf, trimItem } from '../../core/timeline/layer-tools.js';
import { overlayToSegment, segmentToOverlay } from '../../core/timeline/convert.js';
import { addMarker, removeMarker, setTrack, updateMarker } from '../../core/timeline/tracks.js';
import { duration, mediaOf, snapFrame, totalDuration } from '../../core/timeline/time.js';
import { EFFECTS } from '../../render/effect-spec.js';
import { thumbnail } from '../../media/thumbs.js';
import { $, el, formatLength, formatOffset, formatTime, icon } from '../dom.js';
import { button, row as fieldRow } from '../fields.js';
import { describe } from '../report.js';
import { openCover } from '../cover.js';
import { openSheet } from '../sheet.js';

const HEAD = 84; // bề ngang cụm nút đầu track, nằm bên trái giây 0 và trượt theo timeline
const PPS = 44; // mức phóng ban đầu, điểm ảnh mỗi giây
const ORDER = ['video', 'overlay', 'audio', 'text', 'effect'];
const EMPTY = { audio: 'Thêm âm thanh', text: 'Thêm văn bản', overlay: 'Thêm lớp phủ' };
const MUTABLE = new Set(['video', 'overlay', 'audio']);
const TRACK_ICONS = { text: 'text', effect: 'vfx', audio: 'music', overlay: 'layer' };
const HOLD_MS = 280;
const MOVE_PX = 6;
const SNAP_PX = 10;
const TAB_OF = { textAnimations: 'text', overlays: 'layer', audioClips: 'audio' };

export class Timeline {
  constructor(root, context) {
    const { store, player, showAdd } = context;
    this.root = root;
    this.context = context;
    this.store = store;
    this.showAdd = showAdd;
    this.openDrawer = (page) => context.openDrawer('effects', page);
    this.player = player;
    this.pps = 0;
    this.drag = null;
    this.modeSnap = el('button', { type: 'button', textContent: 'Bám beat', onclick: () => store.set({ exact: false }) });
    this.modeExact = el('button', { type: 'button', textContent: 'Chính xác', onclick: () => store.set({ exact: true }) });
    this.modePro = el('button', { type: 'button', id: 'mode-pro', textContent: 'Pro', onclick: () => store.setSettings((s) => { s.uiMode = s.uiMode === 'pro' ? 'simple' : 'pro'; }) });
    const zoom = (name, label, factor) =>
      el('button', { type: 'button', className: 'icon', ariaLabel: label, onclick: () => this.zoom(factor) }, icon(name));
    this.hintText = el('span');
    this.hint = el('div', { id: 'tl-hint', hidden: true }, this.hintText,
      el('button', { type: 'button', textContent: 'Hủy', onclick: () => store.set({ swapFrom: null }) }));
    this.scroll = el('div', { id: 'tl-scroll' });
    this.tools = el('div', { id: 'tl-tools' });
    this.tools.append(
      el('div', { id: 'tl-strip' },
        el('div', { className: 'switch', role: 'group', ariaLabel: 'Cách cắt' }, this.modeSnap, this.modeExact),
        $('compare'), $('loop'), zoom('zoomOut', 'Thu nhỏ timeline', 1 / 1.5), zoom('zoomIn', 'Phóng to timeline', 1.5),
        el('button', { type: 'button', id: 'tl-fit', className: 'icon', ariaLabel: 'Vừa màn hình', onclick: () => this.fit() }, icon('fit')),
        el('button', { type: 'button', id: 'marker-add', className: 'icon', ariaLabel: 'Đặt marker tại đầu phát', onclick: () => this.mark() }, icon('flag')),
        this.modePro,
        el('button', { type: 'button', id: 'clear-all', className: 'danger', textContent: 'Xóa hết', onclick: () => context.clearProject(store.project.mode) })));
    this.adder = el('button', { type: 'button', id: 'add-open', className: 'primary', ariaLabel: 'Thêm video, nhạc, chữ', onclick: () => showAdd() }, icon('plus'));
    this.playhead = el('i', { id: 'tl-playhead' });
    root.append(
      this.tools, this.hint, el('div', { id: 'tl-view' }, this.scroll, this.playhead, $('clock'), this.adder),
    );
    this.scroll.addEventListener('scroll', () => this.scrub());
    this.scroll.addEventListener('pointerdown', (e) => this.pan(e));
    this.scroll.addEventListener('wheel', (e) => {
      if (e.deltaX || e.shiftKey || e.ctrlKey || this.scroll.scrollHeight > this.scroll.clientHeight + 1) return;
      e.preventDefault();
      this.scroll.scrollLeft += e.deltaY;
    }, { passive: false });
    // Chạm vào chỗ trống thì bỏ chọn và về thanh công cụ gốc.
    this.scroll.addEventListener('click', (e) => {
      if (!this.panned && !e.target.closest('button, .handle, .tick.grab, #tl-ruler') && (store.tab || store.itemId)) store.set({ tab: null, tool: null, itemId: null });
    });
    // Khi đang giữ một đoạn, chặn trình duyệt cuộn ngang.
    this.scroll.addEventListener('touchmove', (e) => { if (this.drag?.active) e.preventDefault(); }, { passive: false });
    this.scroll.addEventListener('touchstart', (e) => { if (e.touches.length === 2) this.pinch(e); }, { passive: false });
    this.scroll.addEventListener('contextmenu', (e) => e.preventDefault());
    player.addEventListener('time', () => this.movePlayhead());
    new ResizeObserver(() => {
      if (!this.scroll.clientWidth || (this.scroll.clientWidth === this.width && !this.stale)) return;
      if (!this.drag) this.render();
    }).observe(this.scroll);
    this.render();
  }

  get project() { return this.store.project; }
  get pad() { return Math.round(this.width / 2); }
  x(sec) { return this.pad + sec * this.pps; }
  secAt(clientX) { return (clientX - this.body.getBoundingClientRect().left - this.pad) / this.pps; }

  // Đầu phát đứng giữa nên cả video phải nằm gọn trong nửa màn hình mới luôn nhìn thấy hết.
  fitScale(total) { return Math.max(0.4, (this.scroll.clientWidth / 2 - 8) / total); }

  // Thu cả video vừa khít bề ngang.
  fit() {
    const total = totalDuration(this.project);
    if (!total) return;
    this.pps = Math.min(400, this.fitScale(total));
    this.render();
  }

  // Chụm hai ngón để phóng timeline. Trong lúc chụm chỉ co giãn hình, thả tay mới vẽ lại.
  pinch(e) {
    e.preventDefault();
    if (this.drag) {
      clearTimeout(this.drag.timer);
      this.drag.moved = true;
    }
    const total = totalDuration(this.project);
    if (!total || this.drag?.active) return;
    const gap = ({ touches: [a, b] }) => Math.max(20, Math.abs(a.clientX - b.clientX));
    const { target } = e;
    this.player.pause();
    this.pinching = true;
    const from = { gap: gap(e), pps: this.pps };
    const { body } = this;
    const sec = this.player.time;
    body.style.transformOrigin = `${this.x(sec)}px 0`;
    const move = (m) => {
      if (m.touches.length < 2) return;
      m.preventDefault();
      this.pps = Math.min(400, Math.max(Math.min(this.fitScale(total), 24), (from.pps * gap(m)) / from.gap));
      body.style.transform = `scaleX(${this.pps / from.pps})`;
    };
    const stop = () => {
      target.removeEventListener('touchmove', move);
      target.removeEventListener('touchend', stop);
      target.removeEventListener('touchcancel', stop);
      this.pinching = false;
      this.render();
    };
    target.addEventListener('touchmove', move, { passive: false });
    target.addEventListener('touchend', stop);
    target.addEventListener('touchcancel', stop);
  }

  mark() {
    this.store.edit((p) => addMarker(p, this.player.time), () => 'Đã đặt marker. Chạm lá cờ trên thước để đổi tên hoặc xóa.');
  }

  zoom(factor) {
    const total = totalDuration(this.project);
    if (!total) return;
    const fit = this.fitScale(total);
    this.pps = Math.min(400, Math.max(Math.min(fit, 24), this.pps * factor));
    this.render();
  }

  render() {
    this.root.hidden = !this.project.segments.length;
    // Đang bị ngăn kéo thay chỗ thì chưa vẽ, hiện lại mới vẽ theo dự án mới nhất.
    this.stale = !this.scroll.clientWidth;
    if (this.stale) return;
    const p = this.project;
    const total = totalDuration(p);
    // Dự án khác thì tính lại mức phóng cho vừa màn hình.
    if (this.shownId !== p.id) this.pps = 0;
    if (total) this.shownId = p.id;
    this.width = this.scroll.clientWidth;
    if (!this.pps) this.pps = PPS;
    this.tools.hidden = !this.store.more;
    this.modeSnap.setAttribute('aria-pressed', !this.store.exact);
    this.modeExact.setAttribute('aria-pressed', this.store.exact);
    this.modeExact.textContent = p.mode === 'manual' ? 'Tự do' : 'Chính xác';
    this.modePro.setAttribute('aria-pressed', p.settings.uiMode === 'pro');
    const from = p.segments.find((s) => s.id === this.store.swapFrom);
    this.hint.hidden = !from;
    if (from) this.hintText.textContent = `Chạm vào đoạn muốn đổi chỗ với ${from.name}`;

    const top = this.scroll.scrollTop;
    this.body = el('div', { id: 'tl-body', style: { width: `${this.width + total * this.pps}px` } });
    this.body.append(this.ruler(total));
    const pro = p.settings.uiMode === 'pro';
    this.body.classList.toggle('slim', !pro && this.store.drawer !== 'effects');
    for (const track of [...p.tracks].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type))) {
      if (track.type === 'video') this.body.append(this.videoTrack(track));
      else if (total && (track.itemIds.length || (track.type !== 'effect' && (pro || (!this.store.tab && track.type !== 'overlay'))))) this.body.append(...this.layerTrack(track));
    }
    const loop = p.settings.preview.abLoop;
    if (loop) {
      this.body.append(el('div', { id: 'tl-loop', style: { left: `${this.x(loop.startSec)}px`, width: `${(loop.endSec - loop.startSec) * this.pps}px` } }));
    }
    this.scroll.replaceChildren(this.body);
    this.scroll.scrollTop = top;
    this.movePlayhead();
  }

  ruler(total) {
    const ruler = el('div', { id: 'tl-ruler' });
    const p = this.project;
    const gap = p.beatMarkers.length > 1 ? (p.beatMarkers[1].timeSec - p.beatMarkers[0].timeSec) * this.pps : 0;
    for (const beat of p.beatMarkers) {
      if (beat.timeSec > total + 1e-6) break;
      if (!beat.isDownbeat && gap < 7) continue;
      const tick = el('i', { className: beat.isDownbeat ? 'tick down' : 'tick', style: { left: `${this.x(beat.timeSec)}px` } });
      if (this.store.beatEdit) {
        tick.classList.add('grab');
        tick.onpointerdown = (e) => this.dragBeat(e, beat, tick);
      }
      ruler.append(tick);
    }
    const step = [1, 2, 5, 10, 15, 30, 60].find((s) => s * this.pps >= 52) ?? 60;
    for (let t = 0; t < total; t += step) {
      ruler.append(el('span', { className: 'tick-label', style: { left: `${this.x(t)}px` }, textContent: formatTime(t).replace(/\.0$/, '') }));
    }
    for (const marker of p.markers) {
      if (marker.timeSec > total + 1e-6) continue;
      ruler.append(el('button', {
        type: 'button', className: 'marker', ariaLabel: `Marker ${marker.name}, ${formatTime(marker.timeSec)}`, style: { left: `${this.x(marker.timeSec)}px` },
        onpointerdown: (e) => e.stopPropagation(), onclick: () => this.editMarker(marker),
      }, icon('flag')));
    }
    // Chạm thước thì nhảy tới đúng chỗ chạm.
    ruler.onclick = (e) => {
      if (this.panned || e.target.closest('button, .grab')) return;
      this.player.pause();
      this.player.seek(this.secAt(e.clientX));
    };
    return ruler;
  }

  editMarker(marker) {
    const { store, player } = this;
    player.pause();
    player.seek(marker.timeSec);
    const name = el('input', { id: 'marker-name', maxLength: 60, value: marker.name, autocomplete: 'off' });
    const save = (e) => {
      e.preventDefault();
      const value = name.value.trim();
      if (value && value !== marker.name) store.edit((p) => updateMarker(p, marker.id, { name: value }), () => 'Đã đổi tên marker.');
      sheet.close();
    };
    const sheet = openSheet(`Marker tại ${formatTime(marker.timeSec)}`, [
      el('form', { onsubmit: save }, el('label', {}, 'Tên', name),
        fieldRow(el('button', { type: 'submit', className: 'primary', textContent: 'Lưu tên' }),
          button('Xóa marker', () => { store.edit((p) => removeMarker(p, marker.id), () => 'Đã xóa marker.'); sheet.close(); }, { className: 'danger' }))),
    ], { id: 'marker-sheet' });
  }

  // Đầu track: khóa, và tắt tiếng với track có tiếng. Hàng phụ của cùng một track chỉ có nền trống.
  trackHead(track, first = true) {
    const head = el('div', { className: 'track-head', style: { left: `${this.pad - HEAD - 10 - (track.type === 'video' ? 58 : 0)}px` } });
    if (!first) return head;
    const toggle = (key, on, off, name) => {
      const node = el('button', {
        type: 'button', id: `${key}-${track.type}`, ariaLabel: `${name} track ${track.name}`,
        onclick: () => this.store.edit((p) => setTrack(p, track.type, { [key]: !track[key] }), () => `${track[key] ? `Đã bỏ ${name.toLowerCase()}` : `Đã ${name.toLowerCase()}`} track ${track.name}.`),
      }, icon(track[key] ? on : off));
      node.setAttribute('aria-pressed', track[key]);
      return node;
    };
    head.append(MUTABLE.has(track.type) ? toggle('muted', 'mute', 'volume', 'Tắt tiếng') : el('i', {}, icon(TRACK_ICONS[track.type])), toggle('locked', 'lock', 'unlock', 'Khóa'));
    return head;
  }

  // Ô Ảnh bìa đứng ngay trước đoạn đầu tiên, trượt theo timeline.
  coverTile() {
    const p = this.project;
    const media = p.cover && mediaOf(p, p.cover.mediaId);
    const tile = el('button', { type: 'button', id: 'cover-open', className: media ? 'has' : '', ariaLabel: 'Ảnh bìa', style: { left: `${this.pad - 66}px` }, onclick: () => openCover(this.context) }, icon('image'), el('span', { textContent: 'Ảnh bìa' }));
    if (media) thumbnail(media, 0).then((url) => { if (url) tile.style.backgroundImage = `linear-gradient(#0B0B0D8C, #0B0B0D8C), url(${url})`; });
    return tile;
  }

  dragBeat(e, beat, tick) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    this.player.pause();
    tick.setPointerCapture(e.pointerId);
    let at = null;
    tick.onpointermove = (m) => {
      at = Math.max(0, this.secAt(m.clientX));
      tick.style.left = `${this.x(at)}px`;
    };
    tick.onpointerup = tick.onpointercancel = (u) => {
      tick.onpointermove = tick.onpointerup = tick.onpointercancel = null;
      const done = u.type === 'pointerup' && at !== null && this.store.edit((p) => moveBeat(p, beat.id, at), () => `Đã dời mốc beat tới ${formatLength(at)}.`);
      if (!done) this.render();
    };
  }

  // Chỗ hít khi kéo: mốc beat, mép các đoạn và đầu phát. Tắt "Bám beat" thì không hít vào đâu.
  snap(sec, except = null) {
    if (this.store.exact || sec < 0) return snapFrame(this.project, sec);
    const edges = this.project.segments.filter((s) => s.id !== except).flatMap((s) => [s.timeRange.startSec, s.timeRange.endSec]);
    return softSnap(this.project, sec, SNAP_PX / this.pps, [...edges, ...this.project.markers.map((m) => m.timeSec), this.player.time]);
  }

  videoTrack(track) {
    const p = this.project;
    const { swapFrom, lastChanged } = this.store;
    const picked = this.picked;
    const selectedId = picked?.id;
    const row = el('div', { className: `track video${track.locked ? ' locked' : ''}` }, this.trackHead(track));
    this.videoRow = row;
    if (p.segments.length) row.append(this.coverTile());
    const group = p.segments.find((s) => s.id === swapFrom)?.swapGroup;
    this.nodes = new Map();
    p.segments.forEach((seg, i) => {
      const off = i > 0 && seg.lockSync && seg.syncOffsetSec !== 0;
      const classes = ['seg', seg.id === selectedId && 'selected', off && 'off', lastChanged.has(seg.id) && 'changed',
        duration(seg) * this.pps < 52 && 'narrow', group && seg.id !== swapFrom && seg.swapGroup === group && 'suggest'].filter(Boolean).join(' ');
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
    // Giữa hai đoạn luôn có nút chuyển cảnh; ở mép đoạn đang chọn thì nhường chỗ cho tay kéo.
    p.segments.forEach((after, i) => {
      const before = p.segments[i - 1];
      if (!before || before === picked || after === picked) return;
      const on = p.transitions.some((t) => t.toSegmentId === after.id && t.fromSegmentId && t.durationSec > 0);
      const tight = Math.min(duration(before), duration(after)) * this.pps < 52;
      if (tight && !on) return;
      row.append(el('button', {
        type: 'button', className: `cut${tight ? ' tiny' : ''}${on ? ' on' : ''}`, ariaLabel: `${on ? 'Sửa' : 'Thêm'} chuyển cảnh vào ${after.name}`, style: { left: `${this.x(after.timeRange.startSec)}px` },
        onclick: () => this.store.set({ selectedId: after.id, itemId: null, tab: 'edit', tool: 'transition', drawer: null }),
      }, !tight && icon(on ? 'cut' : 'bar')));
    });
    const selected = picked;
    if (selected && !swapFrom) {
      // Tay kéo nằm ngoài đoạn đang chọn; đoạn bên cạnh ngắn thì tay kéo hẹp lại cho khỏi đè hết nó.
      const at = p.segments.indexOf(selected);
      const reach = (near) => `${near ? Math.max(14, Math.min(22, (duration(near) * this.pps) / 3)) : 22}px`;
      const handle = el('div', {
        className: 'handle', role: 'slider', tabIndex: 0, ariaLabel: `Kéo để đổi độ dài ${selected.name}`,
        ariaValueNow: duration(selected), ariaValueMin: 0.1, ariaValueMax: p.settings.maxDurationSec,
        style: { left: `${this.x(selected.timeRange.endSec)}px`, '--reach': reach(p.segments[at + 1]) },
      });
      handle.onpointerdown = (e) => this.resize(e, selected, handle);
      handle.onkeydown = (e) => this.nudge(e, selected);
      row.append(handle);
      if (!selected.lockSync) {
        const head = el('div', { className: 'handle head', ariaLabel: `Kéo để cắt đầu ${selected.name}`, style: { left: `${this.x(selected.timeRange.startSec)}px`, '--reach': reach(p.segments[at - 1]) } });
        head.onpointerdown = (e) => this.trimStart(e, selected, head);
        row.append(head);
      }
      for (const time of keyTimes(p, selected.id)) {
        const at = selected.timeRange.startSec + time;
        if (at >= selected.timeRange.startSec - 1e-6 && at <= selected.timeRange.endSec + 1e-6) row.append(el('i', { className: 'keyframe', style: { left: `${this.x(at)}px` } }));
      }
    }
    return row;
  }

  // Đoạn đang chọn chỉ hiện viền khi đang mở công cụ của clip hoặc ngăn hiệu ứng.
  get picked() {
    const { store } = this;
    return store.itemId || !(store.tab === 'edit' || store.drawer === 'effects') ? null : store.selected;
  }

  // Mỗi loại lớp có một hoặc nhiều hàng; mục trùng thời gian nhau thì xuống hàng dưới.
  layerTrack(track) {
    const p = this.project;
    const kind = { text: 'textAnimations', overlay: 'overlays', effect: 'effects', audio: 'audioClips' }[track.type];
    const rows = [];
    const place = (from, to) => {
      const free = rows.find((r) => r.end <= from + 1e-6);
      if (free) {
        free.end = to;
        return free.node;
      }
      const node = el('div', { className: `track ${track.type}-track${track.locked ? ' locked' : ''}`, title: track.name }, this.trackHead(track, !rows.length));
      rows.push({ node, end: to });
      return node;
    };
    const grouped = new Set();
    const items = p[kind].map((item) => ({ item, span: spanOf(p, item) }))
      .map(({ item, span }) => ({ item, from: span.startSec, to: Math.min(span.endSec, totalDuration(p)) }))
      .filter(({ from, to }) => to > from).sort((a, b) => a.from - b.from);
    for (const { item, from, to } of items) {
      // Các hiệu ứng phủ cả đoạn trùng khít nhau nên gộp thành một thanh ghi đủ tên.
      const isFull = (x) => x.segmentId === item.segmentId && x.timeRange.endSec - x.timeRange.startSec >= 599;
      const stack = track.type === 'effect' && isFull(item) ? p.effects.filter(isFull) : null;
      if (stack && grouped.has(item.segmentId)) continue;
      if (stack) grouped.add(item.segmentId);
      const label = stack?.map((x) => EFFECTS[x.type].name).join(', ') ?? item.text ?? EFFECTS[item.type]?.name ?? mediaOf(p, item.mediaId)?.name ?? track.name;
      const selected = item.id === this.store.itemId;
      const node = el('button', {
        type: 'button', className: `clip ${track.type}${selected ? ' selected' : ''}`, textContent: label, ariaLabel: `${track.name}: ${label}`,
        style: { left: `${this.x(from)}px`, width: `${Math.max(4, (to - from) * this.pps - 1)}px` },
      });
      const row = place(from, to);
      row.append(node);
      node.onclick = (e) => { if (e.detail === 0) this.tapItem(kind, item); };
      if (kind === 'effects') {
        node.onpointerup = () => this.tapItem(kind, item);
        continue;
      }
      node.onpointerdown = (e) => this.grabItem(e, kind, item, from, node);
      if (!selected) continue;
      for (const [edge, at] of [['start', from], ['end', to]]) {
        const handle = el('div', { className: `handle small${edge === 'start' ? ' head' : ''}`, ariaLabel: edge === 'start' ? 'Kéo mép đầu' : 'Kéo mép cuối', style: { left: `${this.x(at)}px` } });
        handle.onpointerdown = (e) => this.edge(e, handle, at, (sec) => (project) => trimItem(project, item.id, edge, sec));
        row.append(handle);
      }
      for (const time of keyTimes(p, item.id)) row.append(el('i', { className: 'keyframe', style: { left: `${this.x(from + time)}px` } }));
    }
    if (rows.length) return rows.map((r) => r.node);
    if (track.type === 'effect') return [];
    const focus = track.type;
    return [el('div', { className: `track empty${track.locked ? ' locked' : ''}` },
      el('i', { className: 'track-head tile', style: { left: `${this.pad - 50}px` } }, icon(TRACK_ICONS[focus])),
      el('button', { type: 'button', className: 'none', style: { left: `${this.pad}px` }, onclick: () => this.showAdd(focus) }, icon('plus'), el('span', { textContent: EMPTY[focus] })))];
  }

  tapItem(kind, item) {
    const { store, player } = this;
    if (kind === 'effects') {
      if (!item.segmentId) return;
      Object.assign(store, { selectedId: item.segmentId, itemId: null });
      this.openDrawer('custom');
      return;
    }
    const { startSec, endSec } = spanOf(this.project, item);
    if (!player.playing && kind !== 'audioClips' && (player.time < startSec || player.time >= endSec)) player.seek(Math.min(startSec + 0.5, (startSec + endSec) / 2));
    store.set({ itemId: item.id, tab: TAB_OF[kind], tool: store.itemId === item.id ? store.tool : null, drawer: kind === 'overlays' ? store.drawer : null });
  }

  // Giữ (cảm ứng) hoặc kéo (chuột) để dời chữ, lớp chồng, âm thanh theo thời gian.
  grabItem(e, kind, item, from, node) {
    if (e.button !== 0 || this.drag) return;
    const startX = e.clientX;
    const drag = { active: false, up: false };
    this.drag = drag;
    let to = from;
    const lift = () => {
      drag.active = true;
      node.setPointerCapture(e.pointerId);
      node.classList.add('lifted');
      this.player.pause();
      navigator.vibrate?.(15);
    };
    if (e.pointerType !== 'mouse') drag.timer = setTimeout(lift, HOLD_MS);
    node.onpointermove = (m) => {
      if (!drag.active) {
        if (Math.abs(m.clientX - startX) < MOVE_PX) return;
        drag.moved = true;
        if (e.pointerType === 'mouse') lift();
        else { clearTimeout(drag.timer); return; }
      }
      this.edgeScroll(m.clientX);
      to = this.snap(from + (m.clientX - startX) / this.pps);
      node.style.left = `${this.x(to)}px`;
      if (kind !== 'overlays') return;
      node.style.transform = `translateY(${m.clientY - e.clientY}px)`;
      drag.up = m.clientY < this.videoRow.getBoundingClientRect().bottom;
      this.offer(drag.up ? 'Thả để đưa lên track chính' : null);
    };
    const finish = (cancelled) => {
      clearTimeout(drag.timer);
      node.onpointermove = node.onpointerup = node.onpointercancel = null;
      this.drag = null;
      if (!drag.active) {
        if (!cancelled && !drag.moved) this.tapItem(kind, item);
        return;
      }
      this.offer(null);
      if (!cancelled && drag.up) {
        if (!this.store.edit((p) => overlayToSegment(p, item.id, { atSec: to }), () => 'Đã đưa lên track chính, chèn ở điểm cắt gần nhất.')) this.render();
        return;
      }
      if (!cancelled && Math.abs(to - from) > 1e-6) {
        this.store.itemId = item.id;
        this.store.tab = TAB_OF[kind];
        if (this.store.edit((p) => moveItem(p, item.id, to), describe)) return;
      }
      this.render();
    };
    node.onpointerup = () => finish(false);
    node.onpointercancel = () => finish(true);
  }

  // Kéo một mép có xem trước vị trí. `commit(sec)` trả về thao tác sửa.
  edge(e, handle, origin, commit) {
    if (e.button !== 0) return;
    e.preventDefault();
    this.player.pause();
    handle.setPointerCapture(e.pointerId);
    this.drag = { active: true };
    const offset = this.secAt(e.clientX) - origin;
    let at = null;
    handle.onpointermove = (m) => {
      if (at === null && Math.abs(m.clientX - e.clientX) < 4) return;
      this.edgeScroll(m.clientX);
      at = this.snap(this.secAt(m.clientX) - offset);
      handle.style.left = `${this.x(at)}px`;
    };
    handle.onpointerup = handle.onpointercancel = (u) => {
      handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
      this.drag = null;
      if (u.type === 'pointerup' && at === null) return this.tapThrough(u, handle);
      if (u.type !== 'pointerup' || at === null || Math.abs(at - origin) < 1e-6 || !this.store.edit(commit(at), describe)) this.render();
    };
  }

  // Tay kéo nằm lấn sang đoạn bên cạnh, nên chạm mà không kéo vẫn phải chọn được đoạn đó.
  tapThrough(e, handle) {
    const under = document.elementsFromPoint(e.clientX, e.clientY).find((node) => !handle.contains(node))?.closest('.seg, .clip');
    if (under) under.click();
    else this.render();
  }

  trimStart(e, seg, handle) {
    const { startSec } = seg.timeRange;
    this.edge(e, handle, startSec, (sec) => (p) => trimHead(p, seg.id, sec - startSec));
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
    const { store } = this;
    store.set({ selectedId: id, itemId: null, tab: 'edit', tool: store.tab === 'edit' ? store.tool : null });
  }

  swap(a, b) {
    this.store.edit((p) => swapSegments(p, a, b), describe);
  }

  grab(e, seg, node) {
    if (e.button !== 0 || this.drag) return;
    const startX = e.clientX;
    const manual = this.project.mode === 'manual';
    const drag = { active: false, target: null, index: null, down: false };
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
      node.style.transform = `translate(${dx}px, ${m.clientY - e.clientY}px)`;
      this.edgeScroll(m.clientX);
      const at = this.secAt(m.clientX);
      drag.down = m.clientY > this.videoRow.getBoundingClientRect().bottom + 6;
      this.offer(drag.down ? 'Thả để đưa xuống lớp phủ' : null);
      if (drag.down) {
        this.nodes.get(drag.target)?.classList.remove('target');
        this.dropMark?.remove();
        Object.assign(drag, { target: null, index: null, start: this.snap(Math.max(0, seg.timeRange.startSec + dx / this.pps), seg.id) });
        return;
      }
      if (manual) {
        this.showDrop(seg, at, drag);
        return;
      }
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
      this.offer(null);
      if (cancelled) { if (drag.active) this.render(); return; }
      if (!drag.active) { if (!drag.moved) this.tap(seg.id); return; }
      this.dropMark?.remove();
      if (drag.down) {
        if (!this.store.edit((p) => segmentToOverlay(p, seg.id, { atSec: drag.start }), () => `Đã đưa ${seg.name} xuống lớp phủ.`)) this.render();
        return;
      }
      if (drag.index !== null && this.store.edit((p) => moveSegment(p, seg.id, drag.index), () => `Đã dời ${seg.name}.`)) return;
      if (drag.target) this.swap(seg.id, drag.target);
      else this.render();
    };
    node.onpointerup = () => finish(false);
    node.onpointercancel = () => finish(true);
  }

  // Dòng nhắc khi kéo clip sang track khác.
  offer(text) {
    const from = this.store.swapFrom;
    this.hint.hidden = !text && !from;
    this.hint.classList.toggle('offer', Boolean(text));
    if (text) this.hintText.textContent = text;
  }

  // Vạch báo chỗ sẽ chèn khi thả tay.
  showDrop(seg, at, drag) {
    const others = this.project.segments.filter((s) => s.id !== seg.id);
    const from = this.project.segments.indexOf(seg);
    let index = others.findIndex((s) => at < (s.timeRange.startSec + s.timeRange.endSec) / 2);
    if (index < 0) index = others.length;
    drag.index = index === from ? null : index;
    this.dropMark ??= el('i', { id: 'tl-drop' });
    const edge = index < others.length ? others[index].timeRange.startSec : others.at(-1)?.timeRange.endSec ?? 0;
    this.dropMark.style.left = `${this.x(edge)}px`;
    this.dropMark.hidden = drag.index === null;
    this.body.append(this.dropMark);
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
      if (end === null && Math.abs(m.clientX - e.clientX) < 4) return;
      this.edgeScroll(m.clientX);
      const raw = Math.max(min, snapFrame(this.project, this.secAt(m.clientX) - offset));
      const manual = this.project.mode === 'manual';
      end = manual ? Math.max(min, this.snap(this.secAt(m.clientX) - offset, seg.id)) : this.store.exact ? raw : snappedEnd(this.project, seg.id, raw);
      ghost.hidden = false;
      ghost.style.left = `${this.x(end)}px`;
      ghost.classList.toggle('flip', this.x(end) - this.scroll.scrollLeft > this.scroll.clientWidth - 110);
      handle.style.left = `${this.x(raw)}px`;
      label.textContent = formatLength(end - seg.timeRange.startSec);
    };
    const finish = (commit, up) => {
      handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
      this.drag = null;
      ghost.remove();
      if (up && end === null) return this.tapThrough(up, handle);
      const moved = end !== null && Math.abs(end - seg.timeRange.endSec) > 1e-6;
      if (!commit || !moved || !this.applyLength(seg, end - seg.timeRange.startSec)) this.render();
    };
    handle.onpointerup = (u) => finish(true, u);
    handle.onpointercancel = () => finish(false);
  }

  nudge(e, seg) {
    const direction = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!direction) return;
    e.preventDefault();
    e.stopPropagation();
    const p = this.project;
    let end = seg.timeRange.endSec + direction / p.settings.fps;
    if (!this.store.exact && p.beatMarkers.length) {
      const ends = p.beatMarkers.map((b) => snapFrame(p, b.timeSec));
      const now = seg.timeRange.endSec;
      end = direction > 0 ? ends.find((t) => t > now + 1e-6) : ends.findLast((t) => t < now - 1e-6 && t > seg.timeRange.startSec + 0.1);
      if (end === undefined) return;
    }
    this.applyLength(seg, end - seg.timeRange.startSec);
    this.scroll.querySelector('.handle')?.focus();
  }

  applyLength(seg, length) {
    const exact = this.store.exact || this.project.mode === 'manual';
    return this.store.edit((p) => resizeSegment(p, seg.id, length, { exact }), describe);
  }

  edgeScroll(clientX) {
    const box = this.scroll.getBoundingClientRect();
    if (clientX > box.right - 32) this.scroll.scrollLeft += 8;
    else if (clientX < box.left + 32) this.scroll.scrollLeft -= 8;
  }

  // Trượt timeline để đầu phát đứng yên trỏ đúng thời gian đang phát.
  movePlayhead() {
    if (!this.body || this.drag?.active || this.pinching) return;
    const left = this.player.time * this.pps;
    if (Math.abs(this.scroll.scrollLeft - left) < 0.75) return;
    this.scroll.scrollLeft = left;
    this.placed = this.scroll.scrollLeft;
  }

  // Người dùng vuốt timeline: đưa thời gian theo. Lệnh cuộn do chính app đặt thì bỏ qua.
  scrub() {
    const { scrollLeft } = this.scroll;
    if (!this.pps || this.drag?.active || this.pinching || Math.abs(scrollLeft - this.placed) < 0.75) return;
    this.placed = scrollLeft;
    if (Math.abs(scrollLeft - this.player.time * this.pps) < 0.75) return;
    if (this.player.playing) this.player.pause();
    this.player.seek(scrollLeft / this.pps);
  }

  // Chuột không vuốt được như ngón tay, nên kéo chỗ trống hoặc thước để trượt timeline.
  pan(e) {
    this.panned = false;
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('button, .handle, .grab')) return;
    const from = { x: e.clientX, left: this.scroll.scrollLeft };
    const move = (m) => {
      if (!this.panned && Math.abs(m.clientX - from.x) < MOVE_PX) return;
      this.panned = true;
      this.scroll.scrollLeft = from.left - (m.clientX - from.x);
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
  }
}
