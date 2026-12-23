// Đo độ dời và góc xoay giữa hai khung hình liền nhau trên ảnh xám nhỏ (Lucas–Kanade nhiều tầng, bỏ bớt vùng có vật thể chạy).
const LEVELS = 4;
const ROUNDS = 6;

export function grayPyramid(rgba, w, h) {
  const base = new Float32Array(w * h);
  for (let i = 0; i < base.length; i += 1) base[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  return pyramid(soften(base, w, h), w, h);
}

function soften(src, w, h) {
  const mid = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const i = y * w + x;
    mid[i] = (src[i - (x > 0 ? 1 : 0)] + 2 * src[i] + src[i + (x < w - 1 ? 1 : 0)]) / 4;
  }
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const i = y * w + x;
    out[i] = (mid[i - (y > 0 ? w : 0)] + 2 * mid[i] + mid[i + (y < h - 1 ? w : 0)]) / 4;
  }
  return out;
}

export function pyramid(data, w, h) {
  const levels = [{ data, w, h }];
  while (levels.length < LEVELS) {
    const a = levels.at(-1);
    const [nw, nh] = [a.w >> 1, a.h >> 1];
    if (Math.min(nw, nh) < 12) break;
    const next = new Float32Array(nw * nh);
    for (let y = 0; y < nh; y += 1) for (let x = 0; x < nw; x += 1) {
      const i = y * 2 * a.w + x * 2;
      next[y * nw + x] = (a.data[i] + a.data[i + 1] + a.data[i + a.w] + a.data[i + a.w + 1]) / 4;
    }
    levels.push({ data: next, w: nw, h: nh });
  }
  return levels;
}

function solve3(m, v) {
  const a = m.map((row, i) => [...row, v[i]]);
  for (let i = 0; i < 3; i += 1) {
    let best = i;
    for (let j = i + 1; j < 3; j += 1) if (Math.abs(a[j][i]) > Math.abs(a[best][i])) best = j;
    if (Math.abs(a[best][i]) < 1e-6) return null;
    [a[i], a[best]] = [a[best], a[i]];
    for (let j = 0; j < 3; j += 1) {
      if (j === i) continue;
      const k = a[j][i] / a[i][i];
      for (let c = i; c < 4; c += 1) a[j][c] -= k * a[i][c];
    }
  }
  return a.map((row, i) => row[3] / row[i]);
}

// Trả về { dx, dy, angle, error }: nội dung khung `now` đã dời và xoay bao nhiêu so với khung `before`.
// dx, dy tính theo phần của bề ngang và bề dọc; angle theo radian; error là sai lệch còn lại, 0 đến 255.
export function motionBetween(before, now) {
  // Đèn nháy làm cả khung sáng tối khác nhau; cân lại trước khi so để không nhầm thành chuyển động.
  const mean = ({ data }) => data.reduce((sum, x) => sum + x, 0) / data.length;
  const lit = Math.max(0.5, Math.min(2, mean(before.at(-1)) / Math.max(1, mean(now.at(-1)))));
  let [dx, dy, angle, error] = [0, 0, 0, 0];
  for (let level = before.length - 1; level >= 0; level -= 1) {
    const { data: a, w, h } = before[level];
    const b = now[level].data;
    if (level < before.length - 1) { dx *= 2; dy *= 2; }
    const [cx, cy] = [(w - 1) / 2, (h - 1) / 2];
    for (let round = 0; round < ROUNDS; round += 1) {
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      const v = [0, 0, 0];
      let [sum, count] = [0, 0];
      const limit = Math.max(6, error * 1.5);
      for (let y = 1; y < h - 1; y += 1) for (let x = 1; x < w - 1; x += 1) {
        const [qx, qy] = [x - cx, y - cy];
        const u = c * qx - s * qy + cx + dx;
        const r = s * qx + c * qy + cy + dy;
        const [ix, iy] = [Math.floor(u), Math.floor(r)];
        if (ix < 1 || iy < 1 || ix >= w - 2 || iy >= h - 2) continue;
        const [fx, fy] = [u - ix, r - iy];
        const i = iy * w + ix;
        const value = ((b[i] * (1 - fx) + b[i + 1] * fx) * (1 - fy) + (b[i + w] * (1 - fx) + b[i + w + 1] * fx) * fy) * lit;
        const j = y * w + x;
        const gap = a[j] - value;
        const gx = (a[j + 1] - a[j - 1]) / 2;
        const gy = (a[j + w] - a[j - w]) / 2;
        const size = Math.abs(gap);
        const weight = size <= limit ? 1 : limit / size;
        // Đạo hàm theo góc xoay quanh tâm khung.
        const gr = gy * qx - gx * qy;
        m[0][0] += weight * gx * gx; m[0][1] += weight * gx * gy; m[0][2] += weight * gx * gr;
        m[1][1] += weight * gy * gy; m[1][2] += weight * gy * gr; m[2][2] += weight * gr * gr;
        v[0] += weight * gx * gap; v[1] += weight * gy * gap; v[2] += weight * gr * gap;
        sum += Math.min(size, 60);
        count += 1;
      }
      if (count < w * h * 0.2) return { dx: 0, dy: 0, angle: 0, error: 255 };
      error = sum / count;
      m[1][0] = m[0][1]; m[2][0] = m[0][2]; m[2][1] = m[1][2];
      const step = solve3(m, v);
      if (!step) return { dx: 0, dy: 0, angle: 0, error };
      // Bước tính trong hệ của khung trước, quay sang hệ của khung sau.
      dx += c * step[0] - s * step[1];
      dy += s * step[0] + c * step[1];
      angle += step[2];
      if (Math.abs(step[0]) + Math.abs(step[1]) < 0.01 && Math.abs(step[2]) < 1e-4) break;
    }
  }
  const { w, h } = before[0];
  return { dx: dx / w, dy: dy / h, angle, error };
}
