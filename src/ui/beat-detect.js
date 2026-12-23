// Dò beat rồi đặt mốc lên timeline. Ở Manual các mốc chỉ để hít khi kéo, không đoạn nào bị đổi.
import { setBeats, setMusic } from '../core/timeline/edit.js';
import { addAudio } from '../core/timeline/layer-tools.js';
import { round } from '../core/timeline/time.js';
import { analyseMusic, AnalyseError } from '../audio/analyse.js';
import { toast } from './dom.js';
import { describe } from './report.js';

// Beat tính theo tệp nhạc; thanh nhạc có thể bị cắt đầu, dời chỗ hoặc đổi tốc độ trên timeline.
const onTimeline = (beats, clip) => beats
  .map((b) => ({ ...b, timeSec: round((b.timeSec - clip.sourceInSec) / clip.speed + clip.timeRange.startSec) }))
  .filter((b) => b.timeSec >= clip.timeRange.startSec - 1e-6 && b.timeSec <= clip.timeRange.endSec + 1e-6 && b.timeSec >= 0);

export async function detectBeatsOf(store, media, clip, place = null) {
  toast(`Đang dò beat của ${media.name}`);
  let result = null;
  try {
    result = await analyseMusic(media);
  } catch (error) {
    if (!(error instanceof AnalyseError)) throw error;
    toast(error.message, true);
  }
  if (!result?.beats.length) {
    if (place) store.edit(place);
    toast('Không thấy nhịp rõ trong bài này. Hãy gõ nhịp, nhập BPM hoặc thêm mốc bằng tay.', true);
    return;
  }
  const manual = store.project.mode === 'manual';
  store.edit((p) => {
    const base = place ? place(p).project : p;
    return setBeats(base, manual ? onTimeline(result.beats, base.audioClips.find((c) => c.id === clip.id)) : result.beats, 'auto');
  }, (report, project) => {
    const head = `Dò được ${result.bpm} BPM${result.confidence < 0.25 ? ', nhưng nhịp không rõ, hãy nghe lại' : ''}.`;
    return manual ? `${head} Bật "Bám beat" để kéo mép hít vào mốc; các đoạn không bị đổi.` : `${head} ${describe(report, project)}`;
  });
}

export async function addMusic(store, media, at) {
  if (store.project.mode === 'manual') {
    if (store.edit((p) => addAudio(p, media, 'music', at), () => 'Đã thêm nhạc. Bấm Dò beat nếu muốn có mốc nhịp.')) store.set({ tab: 'audio', tool: null });
    return;
  }
  await detectBeatsOf(store, media, null, (p) => setMusic(p, media));
}
