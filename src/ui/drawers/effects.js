// Kho hiệu ứng dạng thẻ có hình minh họa, kèm các trang tách nền và mask.
import { beatLink, hasRhythm } from '../../core/timeline/rhythm.js';
import { clearPreset, PresetTargetError, presetHome, putPreset, removePreset } from '../../core/timeline/presets.js';
import { addEffect, copyEffectsToAll, removeEffect, updateEffect } from '../../core/timeline/edit.js';
import { mediaOf } from '../../core/timeline/time.js';
import { defaultParams, EFFECT_GROUPS, EFFECTS, packOf, PHOTO_EFFECTS } from '../../render/effect-spec.js';
import { EFFECT_GROUP_NAMES, EFFECT_LIBRARY } from '../../render/effects_library.js';
import { favourites, toggleFavourite } from '../../storage/device.js';
import { packs } from '../../storage/packs.js';
import { card, noneCard } from '../cards.js';
import { el, toast } from '../dom.js';
import { button, row, slider } from '../fields.js';
import { download, packList } from '../packs.js';
import { warnings } from '../report.js';
import { effectFields } from '../tools/effect-panel.js';
import { chromaPanel, maskPanel, personPanel } from '../tools/picture.js';

const TREAT = [['chroma', 'Tách nền'], ['mask', 'Mặt nạ']];
// Thẻ mở sang trang khác thay vì gắn một hiệu ứng.
const LINKS = { chroma: { name: 'Tách Nền Xanh', page: 'chroma', cats: ['hot', 'overlay'] } };

// Hiệu ứng vừa chạm, để thanh cường độ nhanh biết đang chỉnh cái nào.
let recent = null;

const plain = (text) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('đ', 'd');

export function effectsDrawer(context, wanted, go, query = '') {
  const { store, player } = context;
  const p = store.project;
  const layer = store.item?.kind === 'overlays' ? store.item.item : null;
  const seg = store.selected;
  const target = layer ?? seg;
  if (!target) {
    return { title: 'Hiệu ứng', pages: [], page: wanted, content: () => [el('p', { textContent: 'Thêm video hoặc ảnh trước, rồi chọn một đoạn để gắn hiệu ứng.' })] };
  }
  const own = layer ? [] : p.effects.filter((e) => e.segmentId === seg.id);
  // Hiệu ứng rời gắn theo đoạn trên track chính; lớp phủ có tách nền và mask riêng.
  const pages = layer ? TREAT : [...EFFECT_GROUPS, ['custom', 'Tùy chỉnh'], ['packs', 'Gói tải về'], ...TREAT];
  const page = pages.some(([id]) => id === wanted) ? wanted : layer ? 'chroma' : 'hot';
  const stars = favourites();

  const apply = (type) => {
    // Lúc tải xong người dùng có thể đã chọn đoạn khác hoặc tự gắn rồi, nên tính lại theo dự án lúc này.
    const now = store.selected ?? seg;
    const current = store.project.effects.find((e) => e.segmentId === now.id && e.type === type);
    recent = current ? null : type;
    const done = store.edit((project) => (current ? removePreset(project, current.id)
      : (EFFECT_LIBRARY[type] ? putPreset : addEffect)(project, now.id, type, defaultParams(type), hasRhythm(project) ? beatLink(type) : { beatReactive: Boolean(EFFECTS[type].beat) && project.beatMarkers.length > 0 })), warnings);
    if (done && !current) player.preview(now.timeRange);
  };

  // Chạm thẻ của gói chưa có thì tải gói rồi mới gắn. Đã gắn sẵn mà thiếu gói thì chỉ tải.
  const pick = async (type) => {
    const pack = packOf(type);
    if (!pack || packs.has(pack)) {
      apply(type);
      return;
    }
    if (packs.loading.has(pack)) return;
    const attached = own.some((e) => e.type === type);
    if (await download([pack]) && !attached && store.drawer === 'effects' && !store.project.effects.some((e) => e.segmentId === store.selectedId && e.type === type)) apply(type);
  };

  const clear = () => {
    if (own.length) store.edit((project) => own.reduce((result, e) => removePreset(result.project, e.id), { project }), () => `Đã bỏ mọi hiệu ứng của ${seg.name}.`);
  };

  const grid = () => {
    const words = plain(query.trim());
    const wants = (id, cats, name) => (words ? plain(name).includes(words) : page === 'fav' ? stars.has(id) : page === 'photo' ? PHOTO_EFFECTS.has(id) : cats.includes(page));
    const cards = Object.entries(EFFECTS).filter(([type, spec]) => wants(type, spec.cats, spec.name)).map(([type, spec]) => card({
      id: type, name: spec.name, fresh: spec.fresh, thumb: `fx-${type}`, on: own.some((e) => e.type === type), get: packOf(type) && !packs.has(packOf(type)), progress: packs.loading.get(packOf(type)), starred: stars.has(type),
      onPick: () => pick(type), onStar: () => { toggleFavourite(type); go(page); },
    }));
    for (const [id, { name, page: to, cats }] of Object.entries(LINKS)) {
      if (wants(id, cats, name)) cards.push(card({ id, name, thumb: `fx-${id}`, link: true, starred: stars.has(id), onPick: () => go(to), onStar: () => { toggleFavourite(id); go(page); } }));
    }
    if (!cards.length && words) return [el('p', { textContent: `Không có hiệu ứng nào tên "${query.trim()}".` })];
    if (cards.length && !words && page !== 'fav') cards.unshift(noneCard(!own.length, clear));
    return [
      page === 'body' && !words && el('p', { textContent: 'App tự nhận ra người trong khung và xử lý ngay trên máy. Khung không có người thì các hiệu ứng này không tác động đúng.' }),
      cards.length ? el('div', { className: 'cards' }, cards) : el('p', { textContent: 'Chưa có hiệu ứng yêu thích. Chạm ngôi sao trên thẻ để ghim vào đây.' }),
    ];
  };

  // Trang 30 preset: preset hình gắn vào đoạn, preset chuyển cảnh gắn vào chỗ cắt, preset chữ gắn vào lớp chữ.
  const place = (id) => {
    const { trigger, duration } = EFFECT_LIBRARY[id];
    if (EFFECTS[id]) { pick(id); return; }
    try {
      const home = presetHome(store.project, id, { segmentId: store.selected?.id ?? seg.id, itemId: store.item?.item.id ?? null, atSec: player.time });
      if (!store.edit((project) => (home.on ? clearPreset : putPreset)(project, home.id, id), warnings)) return;
      if (home.on) toast(`Đã bỏ ${EFFECT_LIBRARY[id].name}.`);
      else {
        toast(trigger === 'cut' ? `Đã đặt ${EFFECT_LIBRARY[id].name} vào đầu ${home.name}.` : `Đã đặt ${EFFECT_LIBRARY[id].name} cho chữ "${home.name}".`);
        player.preview({ startSec: Math.max(0, home.atSec - (trigger === 'cut' ? duration / 2 + 0.6 : 0)), endSec: home.atSec + duration + 0.6 });
      }
    } catch (error) {
      if (!(error instanceof PresetTargetError)) throw error;
      toast(error.message, true);
    }
  };

  const library = () => [
    el('p', { textContent: hasRhythm(p) ? 'Các preset giật, chớp tự chạy đúng beat của nhạc.' : 'Thêm nhạc vào thì các preset giật, chớp tự chạy theo beat.' }),
    ...Object.entries(EFFECT_GROUP_NAMES).flatMap(([group, name]) => [
      el('h3', { textContent: name }),
      group === 'body' && el('p', { textContent: 'Cần có người trong khung thì viền, bóng và phần tách màu mới bám đúng.' }),
      el('div', { className: 'cards' }, Object.entries(EFFECT_LIBRARY).filter(([, x]) => x.group === group).map(([id, preset]) => {
        const need = EFFECTS[id] && packOf(id);
        const on = EFFECTS[id] ? own.some((e) => e.type === id) : isPlaced(id);
        return card({
          id, name: preset.name, thumb: `${preset.trigger === 'cut' ? 'tr' : 'fx'}-${id}`, on, get: need && !packs.has(need), progress: packs.loading.get(need), starred: stars.has(id), onPick: () => place(id),
          onStar: EFFECTS[id] && (() => { toggleFavourite(id); go(page); }),
        });
      })),
    ]),
  ];
  const isPlaced = (id) => {
    try { return presetHome(p, id, { segmentId: seg.id, itemId: store.item?.item.id ?? null, atSec: player.time }).on; } catch { return false; }
  };

  // Thanh cường độ nhanh của hiệu ứng vừa chạm, đứng yên phía trên lưới thẻ.
  const quick = () => {
    const active = own.find((e) => e.type === recent) ?? own.at(-1);
    return active && [
      slider(store, { id: 'quick-mix', label: `${EFFECTS[active.type].name}: cường độ`, value: active.params.intensity }, (project, v) => updateEffect(project, active.id, { params: { intensity: v } })),
      button('Tùy chỉnh', () => go('custom'), { id: 'quick-custom' })];
  };

  const custom = () => [
    !own.length && el('p', { textContent: `${seg.name} chưa có hiệu ứng nào. Chọn một thẻ ở các nhóm đầu ngăn.` }),
    ...own.map((e) => el('section', { className: 'tune' },
      el('div', { className: 'tune-head' }, el('h3', { textContent: EFFECTS[e.type].name }), button('Bỏ', () => store.edit((project) => removePreset(project, e.id), warnings), { className: 'danger' })),
      effectFields(store, seg, e))),
    own.length > 0 && p.segments.length > 1 && row(button('Chép hiệu ứng sang mọi đoạn', () => store.edit((project) => copyEffectsToAll(project, seg.id), () => 'Đã chép sang mọi đoạn.'))),
  ];

  const content = {
    custom, preset: library, packs: () => packList(store), chroma: () => [el('h3', { textContent: 'Tách người' }), ...personPanel(context, target), el('h3', { textContent: 'Phông xanh' }), ...chromaPanel(context, target)], mask: () => maskPanel(context, target),
  }[query.trim() ? 'grid' : page] ?? grid;
  return {
    search: !layer,
    strip: content === grid || content === library ? quick() : null,
    title: `Hiệu ứng: ${layer ? mediaOf(p, layer.mediaId).name : seg.name}`, pages, page,
    content: () => [
      !player.effects.supported && el('p', { className: 'warn', textContent: 'Máy này không có WebGL2 nên không hiện được hiệu ứng, chỉnh màu và tách nền.' }),
      ...content(),
    ],
  };
}
