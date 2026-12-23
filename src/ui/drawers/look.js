// Ngăn Màu và chất lượng: kiểu cài sẵn, bộ lọc, tùy chỉnh, chất lượng video.
import { COLOR_PRESETS } from '../../core/color/presets.js';
import { BUILTIN_LUTS } from '../../core/lut/builtin.js';
import { clearLuts, resetColor, setPreset, setQuality, setSteady } from '../../core/timeline/grade-tools.js';
import { mediaOf } from '../../core/timeline/time.js';
import { analyseSteady, steadyCovers } from '../../media/steady.js';
import { card, noneCard } from '../cards.js';
import { el } from '../dom.js';
import { button, choices, hint, row, slider } from '../fields.js';
import { warnings } from '../report.js';
import { lutFields } from '../tools/effect-panel.js';
import { colorPanel } from '../tools/picture.js';
import { working } from '../working.js';

const PAGES = [['preset', 'Kiểu cài sẵn'], ['lut', 'Bộ lọc'], ['color', 'Tùy chỉnh'], ['quality', 'Chất lượng video']];
const FIXES = [
  ['denoise', 'Giảm nhiễu', 'Làm mịn hạt lấm tấm ở cảnh tối, giữ nguyên đường nét.', 0.5],
  ['deflicker', 'Xóa nhấp nháy', 'Kéo độ sáng của các khung liền nhau về gần bằng nhau, hợp với cảnh đèn nháy.', 0.8],
  ['stabilize', 'Ổn định', 'Bù rung tay. Hình được phóng nhẹ để giấu mép.', 0.6],
];
let scope = 'one';

export function lookDrawer(context, wanted, go) {
  const { store, player } = context;
  const p = store.project;
  const layer = store.item?.kind === 'overlays' ? store.item.item : null;
  const seg = store.selected;
  const target = layer ?? seg;
  if (!target) return { title: 'Màu và chất lượng', pages: [], page: wanted, content: () => [el('p', { textContent: 'Thêm video hoặc ảnh trước, rồi chọn một đoạn để chỉnh màu.' })] };
  const media = mediaOf(p, layer?.mediaId ?? seg.source.mediaId);
  // Kiểu cài sẵn và bộ lọc áp lên track chính; lớp phủ chỉnh tay và chỉnh chất lượng.
  const pages = layer ? PAGES.slice(2) : PAGES;
  const page = pages.some(([id]) => id === wanted) ? wanted : 'color';
  const reset = (action, text, disabled) => row(button('Đặt lại', () => store.edit(action, () => text), { id: 'look-reset', disabled }));

  const presets = () => {
    const now = seg.picture.preset;
    const id = scope === 'all' ? null : seg.id;
    const put = (preset, mix) => (project) => setPreset(project, id, preset, mix, preset && BUILTIN_LUTS.find((l) => l.id === preset.lutId));
    const current = COLOR_PRESETS.find((x) => x.id === now?.id);
    return [
      choices('Áp dụng cho', [['one', `Riêng ${seg.name}`], ['all', 'Mọi đoạn']], scope, (value) => { scope = value; go(page); }),
      current && row(slider(store, { id: 'preset-mix', label: 'Cường độ', value: now.mix, min: 0.05 }, (project, v) => put(current, v)(project))),
      el('div', { className: 'cards' }, noneCard(!current, () => store.edit(put(null), warnings), 'Gốc'),
        COLOR_PRESETS.map((x) => card({ id: `look-${x.id}`, name: x.name, thumb: `look-${x.id}`, on: x === current, onPick: () => store.edit(put(x, now?.mix ?? 1), warnings) }))),
      reset(put(null), 'Đã đưa màu về gốc.', !current),
    ];
  };

  const luts = () => [
    ...lutFields(store, seg, () => go(page)),
    reset(clearLuts, 'Đã bỏ bộ lọc của mọi đoạn.', !p.lut.globalLutId && !p.segments.some((s) => s.lutOverride)),
  ];

  const color = () => [...colorPanel(context, target), reset((project) => resetColor(project, target.id), 'Đã đưa màu về gốc.', !target.picture.grade && Object.values(target.picture.color).every((v) => v === 0))];

  const quality = () => {
    const now = target.picture.quality ?? {};
    const video = media.kind === 'video' && !seg?.source?.freeze;
    const from = layer ? layer.sourceInSec : seg.source.inSec;
    const range = { startSec: from, endSec: layer ? from + (layer.timeRange.endSec - layer.timeRange.startSec) * layer.speed : seg.source.outSec };
    const known = video && steadyCovers(media, range);
    const set = (key) => (project, v) => setQuality(project, target.id, { [key]: v });
    const turnOn = async (key, value) => {
      player.pause();
      let steady = null;
      if (key !== 'denoise' && !known) {
        steady = await working('Đang phân tích video', (progress) => analyseSteady(media, range, progress));
        if (!steady) return;
      }
      store.edit((project) => set(key)(steady ? setSteady(project, media.id, steady).project : project, value), warnings);
    };
    const stale = !known && (now.deflicker || now.stabilize);
    return [
      stale && el('p', { className: 'warn', textContent: 'Đoạn này đang dùng phần video chưa được phân tích, nên ổn định và xóa nhấp nháy chưa có tác dụng.' }),
      stale && row(button('Phân tích lại', () => turnOn(now.stabilize ? 'stabilize' : 'deflicker', now.stabilize || now.deflicker), { className: 'primary', id: 'quality-again' })),
      ...FIXES.map(([key, name, note, value]) => el('section', { className: 'tune' },
        el('div', { className: 'tune-head' }, el('h3', { textContent: name }), now[key]
          ? button('Tắt', () => store.edit((project) => set(key)(project, 0), warnings), { id: `${key}-off` })
          : button('Bật', () => turnOn(key, value), { id: `${key}-on`, className: 'primary', disabled: key !== 'denoise' && !video })),
        now[key] ? row(slider(store, { id: `quality-${key}`, label: 'Mức', value: now[key], min: 0.05 }, set(key)))
          : el('p', { textContent: key !== 'denoise' && !video ? 'Chỉ dùng được với video, không dùng cho ảnh.' : note }))),
      reset((project) => setQuality(project, target.id, null), 'Đã bỏ mọi chỉnh sửa chất lượng.', !target.picture.quality),
      hint('Ổn định và xóa nhấp nháy cần phân tích đoạn video một lần, chạy trên máy. Ổn định chỉ bù rung tay vừa phải, không cứu được cảnh giật mạnh hoặc nhòe.'),
    ];
  };

  return {
    title: `Màu: ${layer ? media.name : seg.name}`, pages, page,
    content: () => [
      !player.effects.supported && el('p', { className: 'warn', textContent: 'Máy này không có WebGL2 nên không hiện được chỉnh màu.' }),
      ...{ preset: presets, lut: luts, color, quality }[page](),
    ],
  };
}
