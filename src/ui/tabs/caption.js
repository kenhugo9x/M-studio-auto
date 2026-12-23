// Nhóm Phụ đề: nhập, đặt giờ, sửa từng câu và đổi kiểu cả loạt.
import { subtitlesOf } from '../../core/text/styles.js';
import { patchItem, spanOf } from '../../core/timeline/layer-tools.js';
import { el, formatTime, icon } from '../dom.js';
import { openAuto, openCaptionStyles, openImport, openLyrics, saveSrt } from '../tools/caption-tools.js';

function cuePanel({ store, player, remove }) {
  const p = store.project;
  const jump = (t) => { player.pause(); player.seek(Math.min(spanOf(p, t).startSec + 0.2, spanOf(p, t).endSec - 0.02)); };
  return [
    el('ol', { className: 'cues' }, subtitlesOf(p).map((t) => {
      const input = el('input', { value: t.text.replace(/\n/g, ' / '), maxLength: 300, ariaLabel: `Lời câu lúc ${formatTime(spanOf(p, t).startSec)}`, onfocus: () => jump(t) });
      input.onchange = () => {
        const text = input.value.trim().replace(/\s+\/\s+/g, '\n');
        if (text) store.edit((q) => patchItem(q, t.id, { text, words: [] }));
        else store.set({});
      };
      return el('li', {},
        el('button', { type: 'button', className: 'cue-time', textContent: formatTime(spanOf(p, t).startSec), ariaLabel: 'Chỉnh giờ, kiểu của câu này', onclick: () => { jump(t); store.set({ tab: 'text', itemId: t.id, tool: null }); } }),
        input, el('button', { type: 'button', className: 'icon danger', ariaLabel: 'Xóa câu này', onclick: () => remove(t.id) }, icon('trash')));
    })),
    el('p', { className: 'muted', textContent: 'Chạm vào giờ để chỉnh riêng câu đó. Dấu / có khoảng trắng hai bên là xuống dòng.' }),
  ];
}

export function captionTab(context) {
  const { store } = context;
  const count = subtitlesOf(store.project).length;
  const tools = [
    { id: 'subImport', icon: 'plus', name: 'Nhập phụ đề', run: () => openImport(context) },
    { id: 'subAuto', icon: 'audio', name: 'Phụ đề tự động', run: () => openAuto(context) },
    { id: 'subLyric', icon: 'music', name: 'Lời bài hát', run: () => openLyrics(context) },
    { id: 'subStyle', icon: 'style', name: 'Mẫu phụ đề', run: () => openCaptionStyles(context) },
    { id: 'cues', icon: 'list', name: 'Sửa từng câu', disabled: !count, gap: true },
    { id: 'subSave', icon: 'download', name: 'Lưu tệp SRT', disabled: !count, run: () => saveSrt(context) },
  ];
  return { tools, panel: store.tool === 'cues' && count ? cuePanel(context) : null };
}
