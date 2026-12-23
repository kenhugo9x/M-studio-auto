// Sửa hiệu ứng, màu và phần giữ mặt của template trong một khoảng [start, end]. Ngoài khoảng đó hình không đổi.
import { apply, newId } from '../timeline/edit.js';
import { EditError, round, snapFrame, totalDuration } from '../timeline/time.js';
import { clamp } from './math.js';
import { inOrder, REEL_FX } from './reel.js';

const LISTS = ['fx', 'color', 'guards'];

// Cắt mọi mục tại hai mép khoảng. Hai nửa cùng điểm gốc nên nối lại vẫn liền.
function cutAt(list, sec) {
  return list.flatMap((x) => (sec > x.startSec + 1e-6 && sec < x.endSec - 1e-6 ? [{ ...x, endSec: sec }, { ...structuredClone(x), id: newId('reel'), startSec: sec }] : [x]));
}

export function rangeOf(p, [from, to]) {
  const total = totalDuration(p);
  const [startSec, endSec] = [snapFrame(p, clamp(Math.min(from, to), 0, total)), snapFrame(p, clamp(Math.max(from, to), 0, total))];
  if (endSec - startSec < 0.1 - 1e-6) throw new EditError('Khoảng cần dài ít nhất 0,1 giây.');
  return { startSec, endSec };
}

// Khoảng ngắn thì nảy dày hơn để ít nhất trúng hai nhịp; không trúng nhịp nào thì chạy một lần như thường.
function beatsApart(p, wanted, startSec, endSec) {
  const inside = p.beatMarkers.filter((b) => b.timeSec >= startSec - 0.03 && b.timeSec < endSec).length;
  if (!wanted || !inside) return 0;
  return [wanted, 2, 1].find((n) => n <= wanted && inside >= n * 2) ?? 1;
}

// `change`: level (mức hiệu ứng), types (chỉ những loại này), colorLevel, faces, geometry, add (loại thêm vào).
export function editReelRange(project, range, change) {
  return apply(project, (p) => {
    if (!p.reel) throw new EditError('Dự án này không dựng bằng template có hiệu ứng theo thời gian.');
    const { startSec, endSec } = rangeOf(p, range);
    const { reel } = p;
    for (const key of LISTS) reel[key] = cutAt(cutAt(reel[key], startSec), endSec);
    const hit = (x) => x.startSec >= startSec - 1e-6 && x.endSec <= endSec + 1e-6;
    if (change.level !== undefined) for (const x of reel.fx) if (hit(x) && (!change.types || change.types.includes(x.type))) x.level = change.level;
    if (change.colorLevel !== undefined) for (const x of reel.color) if (hit(x)) x.level = change.colorLevel;
    for (const x of reel.guards) {
      if (!hit(x)) continue;
      if (change.faces !== undefined) x.faces = change.faces;
      if (change.geometry !== undefined) x.geometry = change.geometry;
    }
    if (change.add) {
      const { every, length, params = {} } = REEL_FX[change.add];
      const spanSec = round(endSec - startSec);
      const beatEvery = reel.onBeat ? beatsApart(p, REEL_FX[change.add].beats, startSec, endSec) : 0;
      reel.fx.push({ id: newId('reel'), type: change.add, startSec, endSec, originSec: startSec, spanSec, level: 1, added: true, params: { amount: 0.8, seed: 1 + (reel.fx.length % 20), ...params, ...(beatEvery && ['flash', 'zoomBlur'].includes(change.add) && { peak: 0.08 }) }, ...(every && { everySec: every, lengthSec: length }), ...(beatEvery && { beatEvery, lengthSec: length }) });
    }
    if (change.reset) {
      reel.fx = reel.fx.filter((x) => !(hit(x) && x.added));
      for (const x of [...reel.fx, ...reel.color]) if (hit(x)) x.level = 1;
      for (const x of reel.guards) if (hit(x)) Object.assign(x, { faces: reel.protectFaces, geometry: reel.lockGeometry });
    }
    for (const key of LISTS) reel[key] = joined(reel[key]);
  });
}

// Hai mảnh kề nhau giống hệt nhau thì nhập lại, để danh sách không phình ra sau nhiều lần sửa.
function joined(list) {
  const bare = ({ id, startSec, endSec, ...rest }) => JSON.stringify(rest);
  const out = [];
  for (const x of [...list].sort(inOrder)) {
    const twin = out.find((y) => Math.abs(y.endSec - x.startSec) < 1e-6 && bare(y) === bare(x));
    if (twin) twin.endSec = x.endSec;
    else out.push(x);
  }
  return out;
}
