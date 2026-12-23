// Màn hình Export: xem trước, chọn thông số, kiểm tra máy, xuất, rồi lưu hoặc chia sẻ.
import { owner } from '../app/owner.js';
import { FRAME_RATES, outputBytes, outputOf, RESOLUTIONS, suggestName } from '../core/export/output.js';
import { migrateProject } from '../core/project/migrate.js';
import { validateProject } from '../core/project/validate.js';
import { setOutput, setWatermark } from '../core/timeline/edit.js';
import { mediaOf, totalDuration } from '../core/timeline/time.js';
import { canEncode, runSelfTest } from '../export/encoder-check.js';
import { exportJob } from '../export/job.js';
import { drafts, encoderResult, removeDraft, saveDraft, saveEncoderResult } from '../storage/device.js';
import { credits } from './about.js';
import { ask } from './confirm.js';
import { el, formatLength, formatTime, icon, toast } from './dom.js';
import { allPacks } from './drawers/templates.js';
import { button, fact, row, select } from './fields.js';
import { filePicker } from './media-pick.js';
import { openSaveTemplate } from './my-templates.js';
import { describe } from './report.js';

const PHASES = { prepare: 'Đang chuẩn bị', video: 'Đang dựng hình', mux: 'Đang ghép tiếng và đóng gói' };
const STYLES = [['mark', 'Icon M'], ['text', 'Chữ M-Studio Auto']];
const CORNERS = [['topLeft', 'Trên trái'], ['topRight', 'Trên phải'], ['bottomLeft', 'Dưới trái'], ['bottomRight', 'Dưới phải']];
const embedded = window.self !== window.top;
const megabytes = (bytes) => `${(bytes / 1e6).toLocaleString('vi', { maximumFractionDigits: bytes < 1e7 ? 1 : 0 })} MB`;
const spell = (sec) => (sec < 90 ? `${Math.max(1, Math.round(sec))} giây` : `${Math.round(sec / 60)} phút`);
const keyOf = ({ width, height, fps }) => `${width}x${height}@${fps}`;

let screen = null;
let installPrompt = null;
let system = null;
// Mức nào máy nhận, nhớ theo khung hình và tốc độ để khỏi hỏi lại trình duyệt.
const support = new Map();
let testing = false;

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });

exportJob.addEventListener('settled', () => {
  const { state, result } = exportJob;
  if (state === 'done') {
    toast('Đã xuất xong video.');
    // Tốc độ thật của lần xuất trọn vẹn cho ước tính đúng hơn phép thử mã hóa.
    if (!result.reused) saveEncoderResult(`speed:${keyOf(result)}`, (exportJob.lengthSec * result.fps) / result.sec);
  } else if (state === 'failed') toast('Xuất video không thành công. Mở màn hình Export để xem lý do.', true);
});

async function inspectSystem() {
  const storage = await navigator.storage?.estimate?.().catch(() => null);
  const opfs = await navigator.storage?.getDirectory?.().then(() => true, () => false) ?? false;
  return { opfs, webgl2: Boolean(document.createElement('canvas').getContext('webgl2')), free: storage ? storage.quota - storage.usage : null };
}

async function shareFile(file) {
  try {
    await navigator.share({ files: [file], title: file.name });
  } catch (error) {
    if (error.name !== 'AbortError') toast('Máy không chia sẻ được tệp này. Bấm Lưu về máy rồi gửi từ thư viện.', true);
  }
}

class ExportScreen {
  constructor(context) {
    this.context = context;
    const { player } = context;
    this.name = null;
    this.shot = el('canvas', { id: 'export-shot', ariaLabel: 'Xem trước kèm watermark' });
    this.playButton = el('button', { type: 'button', className: 'round', onclick: () => player.toggle() });
    this.clock = el('output');
    this.nameInput = el('input', { id: 'export-name', maxLength: 80, autocomplete: 'off', oninput: () => { this.name = this.nameInput.value.trim() || null; } });
    this.options = el('div', { id: 'export-options' });
    this.job = el('div', { id: 'export-job' });
    this.more = el('details', { id: 'export-more' }, el('summary', { textContent: 'Dự án, bản nháp và template' }), el('div'));
    this.dialog = el('dialog', { id: 'export-screen', ariaLabel: 'Xuất video' },
      el('header', {}, el('button', { type: 'button', id: 'export-back', className: 'icon', ariaLabel: 'Quay lại dựng', onclick: () => this.dialog.close() }, icon('left')), el('h2', { textContent: 'Xuất video' })),
      el('div', { className: 'export-body' },
        el('div', { className: 'export-view' }, el('div', { className: 'shot' }, this.shot, this.playButton), this.clock),
        el('div', { className: 'export-side' }, el('label', { className: 'export-name' }, 'Tên tệp', this.nameInput), this.options, this.more)),
      this.job);
    this.listeners = [
      [context.store, 'change', ({ detail }) => { if (detail !== 'peek') this.render(); }],
      [player, 'time', () => this.paint()], [player, 'state', () => this.paintPlay()], [exportJob, 'change', () => this.renderJob()],
    ];
    for (const [target, type, run] of this.listeners) target.addEventListener(type, run);
    this.dialog.addEventListener('close', () => this.destroy());
    document.body.append(this.dialog);
    this.dialog.showModal();
    this.render();
    this.paintPlay();
    system ??= inspectSystem();
    system.then((facts) => { this.system = facts; this.renderOptions(); });
  }

  destroy() {
    for (const [target, type, run] of this.listeners) target.removeEventListener(type, run);
    this.context.player.pause();
    this.dialog.remove();
    screen = null;
    this.context.setWatermark(false);
  }

  get project() { return this.context.store.project; }

  get suggested() {
    const p = this.project;
    const pack = p.template && allPacks(this.context.templates).find((x) => x.id === p.template.packId);
    return suggestName(p, pack ? (pack.shortName ?? pack.name).replace(/ \(.*/, '') : null);
  }

  begin() {
    const { store, player, mark, otherProjects } = this.context;
    player.pause();
    exportJob.lengthSec = totalDuration(store.project);
    exportJob.start(store.project, owner.ownerNoWatermark ? null : mark, otherProjects(), this.name ?? this.suggested);
  }

  paint() {
    const { canvas, time } = this.context.player;
    if (this.shot.width !== canvas.width || this.shot.height !== canvas.height) Object.assign(this.shot, { width: canvas.width, height: canvas.height });
    this.shot.getContext('2d').drawImage(canvas, 0, 0);
    this.clock.textContent = `${formatTime(time)} / ${formatTime(totalDuration(this.project))}`;
  }

  paintPlay() {
    const { playing } = this.context.player;
    this.playButton.replaceChildren(icon(playing ? 'pause' : 'play'));
    this.playButton.setAttribute('aria-label', playing ? 'Tạm dừng' : 'Phát');
    this.playButton.classList.toggle('playing', playing);
  }

  render() {
    if (this.name === null && document.activeElement !== this.nameInput) this.nameInput.value = this.suggested;
    this.paint();
    this.renderOptions();
    this.renderJob();
    this.more.lastChild.replaceChildren(...this.projectTools().filter(Boolean));
  }

  // Hỏi trình duyệt từng mức, và thử mã hóa thật ở mức đang chọn.
  async probe() {
    const p = this.project;
    const levels = [...RESOLUTIONS.map(([resolution]) => ({ resolution })), ...FRAME_RATES.map(([fps]) => ({ fps }))].map((x) => outputOf(p, x));
    const missing = levels.filter((output) => !support.has(keyOf(output)));
    if (!missing.length) return;
    for (const output of missing) support.set(keyOf(output), null);
    await Promise.all(missing.map(async (output) => support.set(keyOf(output), await canEncode(output))));
    if (screen === this) this.renderOptions();
  }

  async test() {
    if (testing || exportJob.busy || embedded) return;
    const { player } = this.context;
    const p = this.project;
    const output = outputOf(p);
    testing = true;
    player.pause();
    this.renderOptions();
    try {
      await saveEncoderResult(keyOf(output), await runSelfTest(output, p.settings, p.export, player.canvas));
    } finally {
      testing = false;
    }
    if (screen === this) this.renderOptions();
  }

  segmented(label, options, key) {
    const p = this.project;
    const current = p.export[key];
    return el('div', { className: 'field' }, el('h3', { textContent: label }),
      el('div', { className: 'segments', role: 'group', ariaLabel: label }, options.map(([value, text]) => {
        const known = key === 'keyEverySec' ? null : support.get(keyOf(outputOf(p, { [key === 'resolution' ? 'resolution' : 'fps']: value })));
        const node = button(text, () => this.context.store.edit((q) => setOutput(q, { [key]: value })), {
          disabled: exportJob.busy || (known?.ok === false && value !== current), title: known?.ok === false ? 'Máy này không mã hóa được mức này' : undefined,
        });
        node.setAttribute('aria-pressed', value === current);
        return node;
      })));
  }

  warnings(output, result) {
    const p = this.project;
    const { resolution } = p.export;
    const known = support.get(keyOf(output));
    const sides = p.segments.map((s) => mediaOf(p, s.source.mediaId)).filter((m) => m.width && m.height).map((m) => Math.min(m.width, m.height));
    const best = Math.max(0, ...sides);
    return [
      known?.ok === false && `Máy này không mã hóa được H.264 ${output.width}×${output.height} ở ${output.fps}fps. Chọn mức thấp hơn.`,
      result && !result.ok && known?.ok !== false && `Thử mã hóa không đạt: ${result.reason}. Chọn mức thấp hơn rồi kiểm tra lại.`,
      known?.ok && !known.hardware && 'Mức này không chạy bằng chip mã hóa nên xuất chậm và nóng máy hơn.',
      result?.ok && result.fps < output.fps && `Máy mã hóa ${Math.round(result.fps)} khung/giây, chậm hơn thời gian thực. Video dài sẽ mất nhiều thời gian.`,
      resolution === 2160 && navigator.deviceMemory < 6 && '4K cần nhiều RAM. Máy ít RAM có thể bị Android đóng app giữa chừng.',
      best > 0 && best < resolution && `Video gốc nét nhất là ${best}p, nên xuất ${resolution === 2160 ? '4K' : `${resolution}p`} chỉ làm tệp nặng hơn chứ không nét hơn.`,
      result?.ok && !result.audio && 'Trình duyệt này không mã hóa được AAC nên tiếng sẽ dùng Opus. Một số ứng dụng có thể không phát được tiếng.',
    ].filter(Boolean);
  }

  estimate(output, result) {
    const p = this.project;
    const parts = [...p.segments.map((s) => [s, s.timeRange.endSec - s.timeRange.startSec]), ...p.transitions.map((t) => [t, t.durationSec])];
    const dirty = parts.filter(([x]) => x.cacheStatus !== 'clean');
    const frames = dirty.reduce((sum, [, sec]) => sum + sec, 0) * output.fps;
    const real = encoderResult(`speed:${keyOf(output)}`);
    const time = !dirty.length ? 'vài giây, mọi phần đã render'
      : real ? `khoảng ${spell(frames / real)}` : result?.ok ? `ít nhất ${spell(frames / result.fps)}` : 'chưa rõ';
    return [
      fact('Dung lượng ước tính', `khoảng ${megabytes(outputBytes(p, totalDuration(p)))}`),
      fact('Thời gian ước tính', time),
      fact('Cần render', `${dirty.length}/${parts.length} phần`),
    ];
  }

  renderOptions() {
    this.probe();
    const p = this.project;
    const output = outputOf(p);
    const result = encoderResult(keyOf(output));
    const known = support.get(keyOf(output));
    if (!result && !testing && !this.autoTested?.has(keyOf(output)) && p.segments.length) {
      // Mức chưa thử lần nào trên máy này thì tự thử một lần.
      (this.autoTested ??= new Set()).add(keyOf(output));
      clearTimeout(this.timer);
      this.timer = setTimeout(() => { if (screen === this) this.test(); }, 400);
    }
    const verdict = testing ? 'Đang kiểm tra máy' : result ? (result.ok ? `Đạt, ${Math.round(result.fps)} khung/giây` : 'Không đạt') : 'Chưa kiểm tra';
    const yes = (label, ok) => fact(label, ok ? 'Có' : 'Không', ok ? 'yes' : 'no');
    const open = this.options.querySelector('#device-more')?.open;
    const markOpen = this.options.querySelector('#mark-more')?.open;
    this.options.replaceChildren(...[
      this.segmented('Độ phân giải', RESOLUTIONS, 'resolution'),
      this.segmented('Tốc độ khung hình', FRAME_RATES, 'fps'),
      this.segmented('Keyframe', [[1, '1 giây/mốc'], [2, '2 giây/mốc']], 'keyEverySec'),
      el('p', { className: 'hint', textContent: 'Để 2 giây cho tệp gọn. Chọn 1 giây nếu còn cắt ghép tiếp ở app khác, vì tua chính xác hơn.' }),
      ...this.warnings(output, result).map((text) => el('p', { className: 'caution', role: 'status', textContent: text })),
      el('details', { id: 'device-more', open },
        el('summary', {}, el('span', { textContent: 'Kiểm tra mã hóa' }), el('b', { className: testing || !result ? '' : result.ok ? 'yes' : 'no', textContent: verdict })),
        el('ul', { className: 'facts' },
          fact('Khung hình', `${output.width}×${output.height}, ${output.fps}fps`),
          fact('Mã hóa', result?.codec ?? output.codec),
          known && yes('Chip mã hóa của máy', known.hardware),
          result && yes('Âm thanh AAC', result.audio),
          this.system && yes('WebGL2', this.system.webgl2), this.system && yes('Kho tệp OPFS', this.system.opfs),
          this.system?.free && fact('Còn trống cho app', `${(this.system.free / 1e9).toFixed(1)} GB`))),
      row(button(testing ? 'Đang kiểm tra' : result ? 'Kiểm tra lại' : 'Kiểm tra máy', () => this.test(), { id: 'retest', disabled: testing || exportJob.busy || embedded })),
      el('details', { id: 'mark-more', open: markOpen },
        el('summary', {}, el('span', { textContent: 'Watermark' }), el('b', { textContent: owner.ownerNoWatermark ? 'Tắt, đã mở khóa chủ sở hữu' : 'Có' })),
        ...this.watermarkFields()),
      el('ul', { className: 'facts estimate' }, this.estimate(output, result)),
    ].filter(Boolean));
  }

  watermarkFields() {
    const { store, showAbout } = this.context;
    const keyButton = row(button(owner.unlocked ? 'Đổi khóa chủ sở hữu' : 'Nhập khóa chủ sở hữu', showAbout, { id: 'owner-open' }));
    if (owner.ownerNoWatermark) return [el('p', { textContent: 'Video xuất trên máy này không có watermark.' }), keyButton];
    const now = store.project.export.watermark;
    const change = (values) => store.edit((p) => setWatermark(p, values), describe);
    const opacity = el('input', { id: 'wm-opacity', type: 'range', min: 0.25, max: 0.35, step: 0.01, value: now.opacity });
    opacity.onchange = () => change({ opacity: Number(opacity.value) });
    return [
      row(select('wm-style', 'Kiểu', STYLES, now.style, (style) => change({ style })), select('wm-corner', 'Góc', CORNERS, now.corner, (corner) => change({ corner })),
        el('label', {}, `Độ rõ ${Math.round(now.opacity * 100)}%`, opacity)),
      keyButton,
    ];
  }

  renderJob() {
    const { state, result } = exportJob;
    this.dialog.classList.toggle('busy', state === 'running');
    if (state !== this.jobState) {
      // Bắt đầu hoặc kết thúc xuất thì khóa, mở lại các lựa chọn.
      this.jobState = state;
      this.renderOptions();
    }
    // Giữ nguyên trình phát của tệp vừa xuất khi không có gì đổi.
    if (state === 'done' && this.shownResult === result) return;
    this.shownResult = state === 'done' ? result : null;
    const start = (label, className = 'primary') => button(label, () => this.begin(), { id: 'export-start', className: `${className} wide`, disabled: embedded || !this.project.segments.length });
    this.job.replaceChildren(...{
      idle: () => [embedded && el('p', { textContent: 'Trang xem thử không xuất được video. Mở app trong tab riêng.' }), start('Xuất video')],
      running: () => this.running(),
      done: () => [...this.finished(result), start('Xuất lại', '')],
      cancelled: () => [el('p', { textContent: 'Đã hủy. Các phần đã xong được giữ lại cho lần sau.' }), start('Xuất video')],
      failed: () => [el('p', { className: 'warn', role: 'alert', textContent: exportJob.message }), start('Xuất lại')],
    }[state]().filter(Boolean));
  }

  running() {
    const { phase, done, total, leftSec } = exportJob.progress;
    const part = Math.min(1, done / total);
    const text = [PHASES[phase], phase === 'prepare' ? '' : ` ${Math.round(part * 100)}%`, leftSec ? `, còn khoảng ${spell(leftSec)}` : ''].join('');
    return [
      el('p', { className: 'export-status', textContent: exportJob.stopped ? 'Đang dừng' : text }),
      el('progress', { max: 1, value: part, ariaLabel: PHASES[phase] }),
      el('p', { textContent: 'Giữ app mở và đừng tắt màn hình. Bị ngắt thì lần sau dùng lại các phần đã xong.' }),
      button('Hủy', () => { exportJob.cancel(); this.renderJob(); }, { className: 'wide', disabled: exportJob.stopped }),
    ];
  }

  finished({ file, url, sec, reused, total, audioCodec, width, height, fps }) {
    const canShare = navigator.canShare?.({ files: [file] }) === true;
    return [
      el('p', { className: 'export-status', textContent: `Đã xuất ${file.name}` }),
      el('p', { textContent: `${width}×${height}, ${fps}fps, ${megabytes(file.size)}, mất ${spell(sec)}.${reused ? ` Dùng lại ${reused}/${total} phần đã render.` : ''}` }),
      audioCodec === 'opus' && el('p', { className: 'caution', textContent: 'Tiếng dùng Opus vì trình duyệt này không mã hóa được AAC. Một số ứng dụng có thể không phát được tiếng.' }),
      el('div', { className: 'row' },
        el('a', { id: 'export-save', className: 'button primary', href: url, download: file.name, textContent: 'Lưu về máy' }),
        canShare && button('Chia sẻ', () => shareFile(file), { id: 'export-share' })),
      el('video', { src: url, controls: true, playsInline: true, preload: 'metadata' }),
    ];
  }

  projectTools() {
    const { context } = this;
    const { schema, openProject } = context;
    const p = this.project;
    const saveFile = () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }));
      el('a', { href: url, download: 'project.json' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    const open = async (data, fallbackName) => {
      const project = migrateProject(data);
      const errors = project ? validateProject(schema, project) : ['Tệp trống'];
      if (errors.length) {
        toast(`Không mở được dự án. ${errors[0]}${errors.length > 1 ? ` và ${errors.length - 1} lỗi khác` : ''}.`, true);
        return;
      }
      await openProject(project);
      this.name = null;
      this.render();
      toast(`Đã mở ${project.name || fallbackName}. Bấm Hoàn tác để về dự án trước.`);
    };
    const openFile = async ([file]) => {
      let data;
      try {
        data = JSON.parse(await file.text());
      } catch {
        toast('Tệp này không phải JSON hợp lệ.', true);
        return;
      }
      await open(data, file.name);
    };
    const list = drafts();
    return [
      row(
        button('Lưu bản nháp', async () => { toast((await saveDraft(p)) ? 'Đã lưu bản nháp trên máy này.' : 'Máy không cho lưu bản nháp.'); this.render(); }, { id: 'draft-save' }),
        button('Lưu thành template', () => openSaveTemplate(context), { id: 'template-save' }),
        button('Lưu project.json', saveFile, { disabled: embedded }), filePicker('Mở project.json', 'application/json,.json', false, openFile),
        installPrompt && button('Cài lên máy', () => installPrompt.prompt(), { className: 'primary' })),
      el('h3', { textContent: 'Bản nháp' }),
      list.length ? el('ul', { className: 'drafts' }, list.map((d) => el('li', {},
        el('span', {}, el('b', { textContent: d.project.name }), el('small', {
          textContent: `${new Date(d.savedAt).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}, ${d.project.mode === 'auto' ? 'Auto' : 'Manual'}, ${d.project.segments.length} đoạn, ${formatLength(totalDuration(d.project))}`,
        })),
        button('Mở', () => open(structuredClone(d.project), 'bản nháp'), { ariaLabel: `Mở bản nháp ${d.project.name}` }),
        button('Xóa', async () => {
          const yes = await ask({ title: 'Xóa bản nháp này?', text: 'Không lấy lại được sau khi xóa.', choices: [['yes', 'Xóa bản nháp', 'danger'], [null, 'Hủy']] });
          if (yes) { await removeDraft(d.id); this.render(); }
        }, { className: 'danger', ariaLabel: `Xóa bản nháp ${d.project.name}` })))) : el('p', { textContent: 'Chưa có bản nháp. App giữ 12 bản mới nhất.' }),
      credits(),
    ];
  }
}

export function openExport(context, { start = false } = {}) {
  if (screen) return;
  context.player.pause();
  context.player.compare = null;
  context.setWatermark(true);
  screen = new ExportScreen(context);
  if (start && !exportJob.busy) screen.begin();
}

// Vòng tiến độ chạy quanh mũi tên Export khi đang xuất.
export function trackExport(node) {
  exportJob.addEventListener('change', () => {
    const { state, progress } = exportJob;
    node.classList.toggle('busy', state === 'running');
    node.style.setProperty('--done', state === 'running' && progress ? `${Math.round((progress.done / progress.total) * 100)}%` : '0%');
  });
}
