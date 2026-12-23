// Bảng cài đặt xuất, mở từ nút ▾ cạnh nút Xuất: độ phân giải, tốc độ khung, kiểm tra máy, watermark, tên tệp.
import { owner } from '../app/owner.js';
import { FRAME_RATES, outputBytes, outputOf, RESOLUTIONS, suggestName } from '../core/export/output.js';
import { setOutput, setWatermark } from '../core/timeline/edit.js';
import { mediaOf, totalDuration } from '../core/timeline/time.js';
import { canEncode, runSelfTest } from '../export/encoder-check.js';
import { exportJob } from '../export/job.js';
import { encoderResult, saveDraft, saveEncoderResult } from '../storage/device.js';
import { credits } from './about.js';
import { el, toast } from './dom.js';
import { allPacks } from './drawers/templates.js';
import { button, fact, hint, row, select } from './fields.js';
import { openSaveTemplate } from './my-templates.js';
import { describe } from './report.js';
import { openSheet } from './sheet.js';

const STYLES = [['mark', 'Icon M'], ['text', 'Chữ M-Studio Auto']];
const CORNERS = [['topLeft', 'Trên trái'], ['topRight', 'Trên phải'], ['bottomLeft', 'Dưới trái'], ['bottomRight', 'Dưới phải']];
export const embedded = window.self !== window.top;
export const megabytes = (bytes) => `${(bytes / 1e6).toLocaleString('vi', { maximumFractionDigits: bytes < 1e7 ? 1 : 0 })} MB`;
export const spell = (sec) => (sec < 90 ? `${Math.max(1, Math.round(sec))} giây` : `${Math.round(sec / 60)} phút`);
export const keyOf = ({ width, height, fps }) => `${width}x${height}@${fps}`;
export const levelName = (resolution) => (resolution === 2160 ? '4K' : `${resolution}p`);

let sheet = null;
let system = null;
// Mức nào máy nhận, nhớ theo khung hình và tốc độ để khỏi hỏi lại trình duyệt.
const support = new Map();
let testing = false;
// Tên tệp người dùng tự đặt, nhớ theo dự án cho tới khi đóng app.
const names = new Map();

async function inspectSystem() {
  const storage = await navigator.storage?.estimate?.().catch(() => null);
  const opfs = await navigator.storage?.getDirectory?.().then(() => true, () => false) ?? false;
  return { opfs, webgl2: Boolean(document.createElement('canvas').getContext('webgl2')), free: storage ? storage.quota - storage.usage : null };
}

// Tên tệp gợi ý theo gói, hoặc tên người dùng đã đặt.
const suggested = ({ store, templates }) => {
  const p = store.project;
  const pack = p.template && allPacks(templates).find((x) => x.id === p.template.packId);
  return suggestName(p, pack ? (pack.shortName ?? pack.name).replace(/ \(.*/, '') : null);
};
export const fileName = (context) => names.get(context.store.project.id) ?? suggested(context);

// Mức đang chọn đã thử trên máy này mà không đạt.
export const tooHeavy = (p) => {
  const output = outputOf(p);
  return support.get(keyOf(output))?.ok === false || encoderResult(keyOf(output))?.ok === false;
};

class ExportSettings {
  constructor(context) {
    this.context = context;
    const { player, store } = context;
    this.nameInput = el('input', {
      id: 'export-name', maxLength: 80, autocomplete: 'off',
      oninput: () => {
        const name = this.nameInput.value.trim();
        if (name) names.set(this.project.id, name);
        else names.delete(this.project.id);
      },
    });
    this.options = el('div', { id: 'export-options' });
    this.tools = el('details', { id: 'export-more' }, el('summary', {}, el('span', { textContent: 'Lưu dự án' })), el('div', {}, this.projectTools()));
    const render = ({ detail }) => { if (detail !== 'peek') this.render(); };
    const working = () => { if (exportJob.busy !== this.locked) this.render(); };
    store.addEventListener('change', render);
    exportJob.addEventListener('change', working);
    player.pause();
    player.compare = null;
    // Watermark hiện trên Preview phía sau để thấy ngay khi đổi kiểu, góc, độ rõ.
    context.setWatermark(true);
    this.dialog = openSheet('Cài đặt xuất', [this.options, el('label', { className: 'export-name' }, 'Tên tệp', this.nameInput), this.tools], {
      id: 'quality-sheet',
      onClose: () => {
        store.removeEventListener('change', render);
        exportJob.removeEventListener('change', working);
        sheet = null;
        context.setWatermark(false);
      },
    });
  }

  get project() { return this.context.store.project; }

  render() {
    this.locked = exportJob.busy;
    if (document.activeElement !== this.nameInput) this.nameInput.value = fileName(this.context);
    this.renderOptions();
  }

  // Hỏi trình duyệt từng mức, và thử mã hóa thật ở mức đang chọn.
  async probe() {
    const p = this.project;
    const levels = [...RESOLUTIONS.map(([resolution]) => ({ resolution })), ...FRAME_RATES.map(([fps]) => ({ fps }))].map((x) => outputOf(p, x));
    const missing = levels.filter((output) => !support.has(keyOf(output)));
    if (!missing.length) return;
    for (const output of missing) support.set(keyOf(output), null);
    await Promise.all(missing.map(async (output) => support.set(keyOf(output), await canEncode(output))));
    if (sheet === this) this.renderOptions();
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
    if (sheet === this) this.renderOptions();
  }

  segmented(label, options, key, note = null) {
    const p = this.project;
    const current = p.export[key];
    return el('div', { className: 'field' }, el('h3', {}, label, note && hint(note)),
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
      known?.ok === false && 'Máy không mã hóa được mức này. Chọn mức thấp hơn.',
      result && !result.ok && known?.ok !== false && `Thử mã hóa không đạt: ${result.reason}.`,
      known?.ok && !known.hardware && 'Không có chip mã hóa cho mức này, xuất sẽ chậm.',
      result?.ok && result.fps < output.fps && `Máy mã hóa ${Math.round(result.fps)} khung/giây, xuất lâu hơn độ dài video.`,
      resolution === 2160 && navigator.deviceMemory < 6 && 'Máy ít RAM, xuất 4K có thể bị đóng giữa chừng.',
      best > 0 && best < resolution && `Video gốc chỉ ${best}p, xuất mức này không nét hơn.`,
      result?.ok && !result.audio && 'Không mã hóa được AAC, tiếng dùng Opus: vài app có thể không phát được.',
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
      fact('Bitrate ước tính', `khoảng ${(output.bitrate / 1e6).toLocaleString('vi', { maximumFractionDigits: 1 })} Mbps`),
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
      this.timer = setTimeout(() => { if (sheet === this) this.test(); }, 400);
    }
    const verdict = testing ? 'Đang kiểm tra máy' : result ? (result.ok ? `Đạt, ${Math.round(result.fps)} khung/giây` : 'Không đạt') : 'Chưa kiểm tra';
    const yes = (label, ok) => fact(label, ok ? 'Có' : 'Không', ok ? 'yes' : 'no');
    const open = this.options.querySelector('#device-more')?.open;
    const markOpen = this.options.querySelector('#mark-more')?.open;
    this.options.replaceChildren(...[
      this.segmented('Độ phân giải', RESOLUTIONS, 'resolution'),
      this.segmented('Tốc độ khung hình', FRAME_RATES, 'fps'),
      this.segmented('Keyframe', [[1, '1 giây/mốc'], [2, '2 giây/mốc']], 'keyEverySec', 'Để 2 giây cho tệp gọn. Chọn 1 giây nếu còn cắt ghép tiếp ở app khác, vì tua chính xác hơn.'),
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
        el('summary', {}, el('span', { textContent: 'Watermark' }), el('b', { textContent: owner.ownerNoWatermark ? 'Tắt' : 'Có' })),
        ...this.watermarkFields()),
      el('ul', { className: 'facts estimate' }, this.estimate(output, result)),
    ].filter(Boolean));
  }

  watermarkFields() {
    const { store, showAbout } = this.context;
    const keyButton = owner.unlocked ? row(button('Bật, tắt watermark', () => showAbout(), { id: 'owner-open' })) : '';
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

  projectTools() {
    const { context } = this;
    const p = this.project;
    const saveFile = () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }));
      el('a', { href: url, download: 'project.json' }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    return [
      row(
        button('Lưu bản nháp', async () => { toast((await saveDraft(p)) ? 'Đã lưu bản nháp. Mở lại ở Trang chủ.' : 'Máy không cho lưu bản nháp.'); }, { id: 'draft-save' }),
        button('Lưu thành template', () => openSaveTemplate(context), { id: 'template-save' }),
        button('Lưu project.json', saveFile, { disabled: embedded })),
      credits(),
    ];
  }
}

export function openExportSettings(context) {
  if (sheet) return;
  sheet = new ExportSettings(context);
  sheet.render();
  system ??= inspectSystem();
  system.then((facts) => {
    if (!sheet) return;
    sheet.system = facts;
    sheet.renderOptions();
  });
}
