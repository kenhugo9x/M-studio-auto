// Nút "+": thêm video, ảnh, nhạc, SFX, chữ. Mục hợp với track đang chọn nằm trên cùng.
import { addAudio, addOverlay, addText } from '../core/timeline/layer-tools.js';
import { appendClips } from '../core/timeline/edit.js';
import { totalDuration } from '../core/timeline/time.js';
import { addMusic } from './beat-detect.js';
import { el, icon, toast } from './dom.js';
import { filePicker, readFiles } from './media-pick.js';
import { openSheet } from './sheet.js';

const GROUPS = { video: 'Track video', overlay: 'Lớp phủ', text: 'Chữ', audio: 'Âm thanh' };

// Track mà người dùng đang làm việc: mục đang chọn, rồi tới tab đang mở.
export function trackInFocus(store) {
  const kind = store.item?.kind;
  if (kind === 'textAnimations' || (!kind && store.tab === 'text')) return 'text';
  if (kind === 'overlays') return 'overlay';
  if (kind === 'audioClips' || store.tab === 'audio') return 'audio';
  return store.tab === 'layer' ? 'overlay' : 'video';
}

export function openAdd(context, focus = trackInFocus(context.store)) {
  const { store, player } = context;
  player.pause();
  const p = store.project;
  const at = player.time;
  const isSample = p.id === 'proj_demo';
  const empty = !totalDuration(p);
  const done = () => dialog.close();
  const entry = (name, title, note) => [icon(name), el('span', {}, el('b', { textContent: title }), el('small', { textContent: note }))];
  const files = (name, title, note, accept, multiple, use) => filePicker(entry(name, title, note), accept, multiple, async (list) => { done(); await use(list); }, 'entry');

  const addVideo = async (list) => {
    const items = await readFiles(list, ['video', 'image']);
    if (!items.length) return;
    const report = store.edit((project) => {
      const result = appendClips(project, items, { replace: isSample });
      if (isSample) Object.assign(result.project, { id: `proj_${Date.now().toString(36)}`, name: 'Dự án mới', createdAt: result.project.updatedAt });
      return result;
    }, () => `Đã thêm ${items.length} tệp vào track video.`);
    if (report && isSample) player.seek(0);
  };
  const addLayer = async (list) => {
    const [media] = await readFiles(list, ['video', 'image']);
    if (media && store.edit((project) => addOverlay(project, media, at), () => 'Đã thêm lớp phủ. Kéo trên Preview để đặt chỗ.')) store.set({ tab: 'layer', tool: null });
  };
  const addSound = (role, label) => async (list) => {
    const [media] = await readFiles(list, ['audio', 'video']);
    if (media && store.edit((project) => addAudio(project, media, role, at), () => `Đã thêm ${label} tại đầu phát.`)) store.set({ tab: 'audio', tool: null });
  };
  const music = async (list) => {
    const [media] = await readFiles(list, ['audio']);
    if (media) await addMusic(context, media, at);
  };

  const groups = {
    video: [files('image', 'Video, ảnh', p.mode === 'manual' ? 'Nối vào cuối, giữ nguyên độ dài' : 'Nối vào cuối, kết thúc đúng beat', 'video/*,image/*', true, addVideo)],
    overlay: !empty && [files('layer', 'Video, ảnh phủ lên trên (PIP)', 'Hiện đè lên video, bắt đầu tại đầu phát', 'video/*,image/*', false, addLayer)],
    text: !empty && [el('button', {
      type: 'button', className: 'entry', id: 'add-text',
      onclick: () => {
        done();
        if (store.edit((project) => addText(project, at), () => 'Đã thêm chữ. Kéo trên Preview để đặt chỗ.')) store.set({ tab: 'text', tool: 'content' });
      },
    }, entry('text', 'Chữ', 'Thêm một lớp chữ tại đầu phát'))],
    audio: !empty && [
      files('music', 'Nhạc', p.mode === 'manual' ? 'Thêm một track nhạc tại đầu phát' : 'Đổi nhạc nền và dò beat', 'audio/*', false, music),
      files('volume', 'SFX, giọng nói', 'Âm thanh ngắn hoặc thu âm, đặt tại đầu phát', 'audio/*', false, addSound('sfx', 'âm thanh')),
      files('detach', 'Lấy tiếng từ video', 'Chọn một video, app chỉ dùng phần tiếng', 'video/*', false, addSound('voice', 'tiếng')),
    ],
  };
  const order = [focus, ...Object.keys(GROUPS).filter((key) => key !== focus)].filter((key) => groups[key]);
  const dialog = openSheet('Thêm vào dự án', [
    order.map((key, i) => el('section', { className: i ? '' : 'focus' }, el('h3', { textContent: GROUPS[key] }), groups[key])),
    empty && el('p', { className: 'muted', textContent: 'Thêm video hoặc ảnh trước, rồi mới tới nhạc, chữ và lớp phủ.' }),
  ].flat().filter(Boolean), { id: 'add-sheet' });
  if (!p.segments.length && focus !== 'video') toast('Dự án đang trống. Hãy bắt đầu bằng video hoặc ảnh.');
}
