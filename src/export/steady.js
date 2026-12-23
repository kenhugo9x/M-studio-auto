// Đo rung tay và nháy sáng của một khoảng video. Chỉ đọc khung hình thu nhỏ, không tạo video mới.
import { ALL_FORMATS, BlobSource, Input, VideoSampleSink } from '../../vendor/mediabunny/mediabunny.min.js';
import { grayPyramid, motionBetween } from '../core/video/motion.js';
import { ExportError } from './sources.js';

const LONG_SIDE = 192;

export class Stopped extends Error {}

export async function measure({ blob, name, startSec, endSec, isCancelled, onProgress }) {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new ExportError(`Máy này không giải mã được hình của "${name}". Thử đổi tệp sang MP4 H.264.`);
    const k = LONG_SIDE / Math.max(track.displayWidth, track.displayHeight);
    const [w, h] = [Math.max(16, Math.round(track.displayWidth * k)), Math.max(16, Math.round(track.displayHeight * k))];
    const pen = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true, alpha: false });
    pen.imageSmoothingQuality = 'medium';
    const [times, luma, moves, errors] = [[], [], [], []];
    let before = null;
    for await (const sample of new VideoSampleSink(track).samples(startSec, endSec)) {
      if (isCancelled()) { sample.close(); throw new Stopped(); }
      const at = sample.timestamp;
      sample.draw(pen, 0, 0, w, h);
      sample.close();
      const now = grayPyramid(pen.getImageData(0, 0, w, h).data, w, h);
      const move = before ? motionBetween(before, now) : { dx: 0, dy: 0, angle: 0, error: 0 };
      const { data } = now.at(-1);
      times.push(Number(at.toFixed(4)));
      luma.push(Number((data.reduce((sum, v) => sum + v, 0) / data.length).toFixed(3)));
      moves.push(...[move.dx, move.dy, move.angle].map((v) => Number(v.toFixed(6))));
      errors.push(Number(move.error.toFixed(1)));
      before = now;
      onProgress(Math.min(1, (at - startSec) / Math.max(0.1, endSec - startSec)));
    }
    if (!times.length) throw new ExportError(`Không đọc được khung hình nào của "${name}".`);
    return { times, luma, moves, errors };
  } finally {
    input.dispose();
  }
}
