// Dò beat rồi nối nhạc với hình. Ở Manual các mốc chỉ dùng để hít và cho hiệu ứng nảy theo, không đoạn nào bị đổi.
import { rebeat } from '../core/auto/auto-edit.js';
import { setMusic } from '../core/timeline/edit.js';
import { addAudio } from '../core/timeline/layer-tools.js';
import { beatsOfMedia } from '../core/timeline/rhythm.js';
import { mediaOf } from '../core/timeline/time.js';
import { analyseMusic, AnalyseError } from '../audio/analyse.js';
import { allPacks } from './drawers/templates.js';
import { toast } from './dom.js';
import { describe } from './report.js';

export const packNow = ({ store, templates }) => allPacks(templates).find((x) => x.id === store.project.template?.packId) ?? null;

// `music`: bài mới thay vào timeline Auto. `clipId`: thanh nhạc đang có trên timeline.
export async function detectBeatsOf(context, media, { clipId = null, music = null } = {}) {
  const { store } = context;
  const projectId = store.project.id;
  toast(`Đang dò beat của ${media.name}`);
  let result = null;
  try {
    result = await analyseMusic(media);
  } catch (error) {
    if (!(error instanceof AnalyseError)) throw error;
    toast(error.message, true);
  }
  // Trong lúc dò, người dùng có thể đã mở dự án khác hoặc xóa bài này.
  if (store.project.id !== projectId || (clipId && !store.project.audioClips.some((c) => c.id === clipId))) return;
  if (!result?.beats.length) {
    if (music) store.edit((p) => setMusic(p, music));
    toast('Không thấy nhịp rõ trong bài này. Hãy gõ nhịp, nhập BPM hoặc thêm mốc bằng tay.', true);
    return;
  }
  const manual = store.project.mode === 'manual';
  store.edit((p) => rebeat(p, result.beats, { music, clipId, pack: packNow(context) }), (report, project) => {
    const head = `Dò được ${result.bpm} BPM${result.confidence < 0.25 ? ', nhưng nhịp không rõ, hãy nghe lại' : ''}.`;
    return manual ? `${head} Hiệu ứng nảy theo nhạc; các đoạn không bị cắt hay dời.` : `${head} Điểm cắt và hiệu ứng đã bám beat.${project.reel ? '' : ` ${describe(report, project)}`}`;
  });
}

export async function addMusic(context, media, at) {
  const { store } = context;
  if (store.project.mode !== 'manual') {
    await detectBeatsOf(context, media, { music: media });
    return;
  }
  let clipId = null;
  const added = store.edit((p) => {
    const result = addAudio(p, media, 'music', at);
    clipId = result.made;
    return result;
  }, () => 'Đã thêm nhạc.');
  if (!added) return;
  store.set({ tab: 'audio', tool: null });
  if (!beatsOfMedia(mediaOf(store.project, media.id))) await detectBeatsOf(context, media, { clipId });
}
