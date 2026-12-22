// Dò beat từ âm thanh mono: tìm chỗ âm lượng các dải tần bật lên, đoán tốc độ, rồi lần theo từng beat.

const WINDOW = 512;
const HOP = 128;
const MIN_BPM = 60;
const MAX_BPM = 190;
const COMPRESSION = 30;

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const angle = (-2 * Math.PI) / size;
    for (let k = 0; k < half; k++) {
      const c = Math.cos(angle * k);
      const s = Math.sin(angle * k);
      for (let i = k; i < n; i += size) {
        const j = i + half;
        const x = re[j] * c - im[j] * s;
        const y = re[j] * s + im[j] * c;
        re[j] = re[i] - x;
        im[j] = im[i] - y;
        re[i] += x;
        im[i] += y;
      }
    }
  }
}

// Hai khung cạnh nhau được gộp vào một phép FFT nên chỉ tốn một nửa thời gian.
function analyse(samples, rate) {
  const frames = Math.max(0, Math.floor((samples.length - WINDOW) / HOP) + 1);
  const hann = Float32Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW));
  const edges = [30, 100, 200, 400, 800, 1600, 3200, 5200].map((hz) => Math.round((hz * WINDOW) / rate));
  const bands = edges.length - 1;
  const re = new Float64Array(WINDOW);
  const im = new Float64Array(WINDOW);
  const flux = new Float32Array(frames);
  const low = new Float32Array(frames);
  const energy = new Float32Array(frames);
  const previous = new Float32Array(bands);
  // Nén vừa phải theo độ to chung của bài, để tiếng trống lớn vẫn nổi hơn tiếng phụ ở nửa beat.
  const power = samples.reduce((s, v) => s + v * v, 0) / samples.length;
  const gain = COMPRESSION / (power * WINDOW * WINDOW || 1);
  const push = (f, sign) => {
    let total = 0;
    for (let b = 0; b < bands; b++) {
      let sum = 0;
      for (let k = edges[b]; k < edges[b + 1]; k++) {
        const m = (WINDOW - k) % WINDOW;
        const x = sign > 0 ? re[k] + re[m] : im[k] + im[m];
        const y = sign > 0 ? im[k] - im[m] : re[m] - re[k];
        sum += (x * x + y * y) / 4;
      }
      total += sum;
      const level = Math.log1p(sum * gain);
      const rise = f ? Math.max(0, level - previous[b]) : 0;
      previous[b] = level;
      flux[f] += rise * (b < 2 ? 1.6 : 1);
      if (b < 2) low[f] += rise;
    }
    energy[f] = Math.sqrt(total);
  };
  for (let f = 0; f < frames; f += 2) {
    for (let i = 0; i < WINDOW; i++) {
      re[i] = samples[f * HOP + i] * hann[i];
      im[i] = f + 1 < frames ? samples[(f + 1) * HOP + i] * hann[i] : 0;
    }
    fft(re, im);
    push(f, 1);
    if (f + 1 < frames) push(f + 1, -1);
  }
  return { flux, low, energy, frames };
}

// Bỏ nền chậm để đoạn to và đoạn nhỏ của bài có trọng lượng như nhau.
function normalise(signal, radius) {
  const n = signal.length;
  const sums = new Float64Array(n + 1);
  const squares = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    sums[i + 1] = sums[i] + signal[i];
    squares[i + 1] = squares[i] + signal[i] ** 2;
  }
  return Float32Array.from(signal, (v, i) => {
    const a = Math.max(0, i - radius);
    const b = Math.min(n, i + radius + 1);
    const mean = (sums[b] - sums[a]) / (b - a);
    const deviation = Math.sqrt(Math.max(0, (squares[b] - squares[a]) / (b - a) - mean * mean));
    return Math.max(0, (v - mean) / (deviation + 0.05));
  });
}

function estimatePeriod(signal, frameRate) {
  const mean = signal.reduce((s, v) => s + v, 0) / signal.length;
  const onset = signal.map((v) => v - mean);
  const power = onset.reduce((s, v) => s + v * v, 0) / onset.length;
  const maxLag = Math.ceil((60 / MIN_BPM) * frameRate * 4) + 2;
  const ac = new Float64Array(maxLag + 1);
  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = lag; i < onset.length; i++) sum += onset[i] * onset[i - lag];
    ac[lag] = sum / Math.max(1, onset.length - lag);
  }
  const at = (x) => {
    const i = Math.floor(x);
    return i + 1 > maxLag ? 0 : ac[i] + (ac[i + 1] - ac[i]) * (x - i);
  };
  let best = { score: -1, lag: 0 };
  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += 0.25) {
    const lag = (60 / bpm) * frameRate;
    // Chu kỳ đúng thì cả 1, 2 và 3 lần chu kỳ đều giống nhau; lấy mức thấp nhất để loại nhịp 1,5 beat.
    // Ưu tiên nhẹ vùng quanh 120 BPM khi nửa và gấp đôi tốc độ ngang nhau.
    const comb = Math.min(at(lag), at(lag * 2), at(lag * 3)) + 0.1 * at(lag * 4);
    const prior = Math.exp(-0.5 * Math.log2(bpm / 120) ** 2);
    if (comb * prior > best.score) best = { score: comb * prior, lag };
  }
  // Độ tin cậy: tín hiệu giống chính nó tới mức nào sau 1 và 4 beat. Tiếng ồn cho kết quả gần 0.
  const likeness = power > 0 ? Math.max(at(best.lag), at(best.lag * 4)) / power : 0;
  return { period: best.lag, confidence: Math.min(1, Math.max(0, likeness * 2.5)) };
}

function track(onset, period) {
  const n = onset.length;
  const score = new Float64Array(n);
  const back = new Int32Array(n).fill(-1);
  const from = Math.round(period * 0.6);
  const to = Math.round(period * 1.6);
  const cost = Float64Array.from({ length: to + 1 }, (_, d) => (d < from ? 0 : 60 * Math.log(d / period) ** 2));
  for (let i = 0; i < n; i++) {
    let best = 0;
    for (let d = from; d <= to && d <= i; d++) {
      const value = score[i - d] - cost[d];
      if (value > best) {
        best = value;
        back[i] = i - d;
      }
    }
    score[i] = onset[i] + best;
  }
  let last = n - 1;
  for (let i = Math.max(0, n - to); i < n; i++) if (score[i] > score[last]) last = i;
  const beats = [];
  for (let i = last; i >= 0; i = back[i]) beats.push(i);
  return beats.reverse();
}

function peakAt(onset, i) {
  let k = i;
  for (let j = Math.max(1, i - 2); j <= Math.min(onset.length - 2, i + 2); j++) if (onset[j] > onset[k]) k = j;
  const [a, b, c] = [onset[k - 1] ?? 0, onset[k], onset[k + 1] ?? 0];
  const bend = a - 2 * b + c;
  return bend < 0 ? k + Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / bend)) : k;
}

// Nhạc làm bằng máy có nhịp đều tuyệt đối: khớp thành lưới thẳng sẽ chính xác hơn từng beat riêng lẻ.
function fitGrid(times) {
  let step = (times.at(-1) - times[0]) / (times.length - 1);
  let origin = times[0];
  let index = times.map((_, i) => i);
  for (let round = 0; round < 4; round++) {
    index = times.map((t) => Math.round((t - origin) / step));
    const residual = times.map((t, i) => Math.abs(t - origin - index[i] * step));
    const limit = Math.max(0.02, [...residual].sort((a, b) => a - b)[Math.floor(times.length * 0.7)]);
    const keep = times.map((_, i) => i).filter((i) => residual[i] <= limit);
    const mx = keep.reduce((s, i) => s + index[i], 0) / keep.length;
    const my = keep.reduce((s, i) => s + times[i], 0) / keep.length;
    const spread = keep.reduce((s, i) => s + (index[i] - mx) ** 2, 0);
    if (!spread) break;
    step = keep.reduce((s, i) => s + (index[i] - mx) * (times[i] - my), 0) / spread;
    origin = my - step * mx;
  }
  const inside = times.filter((t) => Math.abs(t - origin - Math.round((t - origin) / step) * step) < 0.03).length;
  return { step, origin, steady: inside / times.length > 0.8 };
}

// Cứ một tiếng mạnh lại một tiếng yếu không có trầm: đang đếm cả nửa beat (thường là hi-hat).
function countsHalfBeats(found, onset, low) {
  const mean = (signal, parity) => {
    const picks = found.filter((_, i) => i % 2 === parity);
    return picks.reduce((s, f) => s + Math.max(signal[f - 1] ?? 0, signal[f], signal[f + 1] ?? 0), 0) / picks.length;
  };
  const ratio = (signal) => {
    const [a, b] = [mean(signal, 0), mean(signal, 1)];
    return Math.min(a, b) / Math.max(a, b, 1e-9);
  };
  return ratio(onset) < 0.8 && ratio(low) < 0.4;
}

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

export function detectBeats(samples, rate) {
  const { flux, low, energy, frames } = analyse(samples, rate);
  const frameRate = rate / HOP;
  const none = { beats: [], bpm: null, steady: false, confidence: 0 };
  if (frames < frameRate * 3) return none;
  const onset = normalise(flux, Math.round(frameRate * 1.5));
  const { period, confidence } = estimatePeriod(onset, frameRate);
  if (!period || !confidence) return none;
  let found = track(onset, period);
  if (countsHalfBeats(found, onset, low) && (60 * frameRate) / period >= 140) found = track(onset, period * 2);
  if (found.length < 4) return none;

  const toSec = (frame) => (frame * HOP + WINDOW * 0.62) / rate;
  const length = samples.length / rate;
  let times = found.map((i) => toSec(peakAt(onset, i)));
  const grid = fitGrid(times);
  if (grid.steady) {
    times = [];
    for (let t = grid.origin - Math.floor(grid.origin / grid.step) * grid.step; t < length; t += grid.step) times.push(t);
    if (grid.step - times[0] < 0.03) times.unshift(times[0] - grid.step);
  }
  times = times.map((t) => Math.max(0, t));

  const frameOf = (t) => Math.min(frames - 1, Math.max(0, Math.round((t * rate - WINDOW * 0.62) / HOP)));
  const kick = times.map((t) => {
    const f = frameOf(t);
    return Math.max(low[f - 1] ?? 0, low[f], low[f + 1] ?? 0);
  });
  const phase = [0, 1, 2, 3]
    .map((p) => ({ p, sum: kick.reduce((s, v, i) => (i % 4 === p ? s + v : s), 0) / Math.ceil((kick.length - p) / 4) }))
    .sort((a, b) => b.sum - a.sum)[0].p;

  const levels = times.map((t, i) => {
    const a = frameOf(t);
    const b = Math.max(a + 1, frameOf(times[i + 1] ?? length));
    let sum = 0;
    for (let f = a; f < b; f++) sum += energy[f];
    return sum / (b - a);
  });
  const sorted = [...levels].sort((a, b) => a - b);
  const quiet = sorted[Math.floor(sorted.length * 0.05)];
  const loud = sorted[Math.floor(sorted.length * 0.95)];
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  return {
    beats: times.map((timeSec, i) => ({
      timeSec: Math.round(timeSec * 1e4) / 1e4,
      isDownbeat: i % 4 === phase,
      strength: Math.round((loud > quiet ? Math.min(1, Math.max(0, (levels[i] - quiet) / (loud - quiet))) : 0.6) * 100) / 100,
    })),
    bpm: Math.round((60 / (grid.steady ? grid.step : median(gaps))) * 10) / 10,
    steady: grid.steady,
    confidence: Math.round(confidence * 100) / 100,
  };
}
