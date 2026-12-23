// Hiệu ứng âm thanh dựng bằng công thức ngay trên máy: không cần mạng, không dính bản quyền.
const TAU = Math.PI * 2;
export const SFX_RATE = 44100;

function random(seed) {
  let s = seed;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2147483648 - 1; };
}

// Nhiễu đi qua bộ lọc cộng hưởng; `pitch(t)` là tần số giữa.
function wind(t, state, noise, pitch, q) {
  const f = 2 * Math.sin((Math.PI * Math.min(8000, pitch)) / SFX_RATE);
  state.low += f * state.band;
  const high = noise() - state.low - q * state.band;
  state.band += f * high;
  return state.band;
}

// Âm có tần số đổi dần: cộng dồn pha để không bị nứt tiếng.
function sweep(state, hz) {
  state.phase = (state.phase ?? 0) + (TAU * hz) / SFX_RATE;
  return Math.sin(state.phase);
}

const bell = (t, hz, decay) => [1, 2.76, 5.4, 8.93].reduce((sum, k, i) => sum + Math.sin(TAU * hz * k * t) * Math.exp(-t * decay * (1 + i * 0.9)) * [1, 0.5, 0.25, 0.12][i], 0);

// [mã, tên, nhóm, độ dài, hàm (t, trạng thái, nhiễu, k là phần đã qua 0..1)]
const LIST = [
  ['whoosh', 'Vút qua', 'Chuyển cảnh', 0.6, (t, s, n, k) => wind(t, s, n, 300 + 3400 * Math.sin(Math.PI * k) ** 2, 0.35) * Math.sin(Math.PI * k) ** 2],
  ['swish', 'Lướt nhanh', 'Chuyển cảnh', 0.28, (t, s, n, k) => wind(t, s, n, 1400 + 5200 * k, 0.5) * Math.sin(Math.PI * k ** 0.6)],
  ['riser', 'Dồn lên', 'Chuyển cảnh', 2, (t, s, n, k) => (wind(t, s, n, 200 + 6000 * k * k, 0.25) * 0.7 + sweep(s, 110 * 2 ** (k * 3)) * 0.3) * k ** 1.6],
  ['reverse', 'Hút ngược', 'Chuyển cảnh', 1, (t, s, n, k) => wind(t, s, n, 900 + 2500 * k, 0.4) * Math.exp((k - 1) * 6)],
  ['impact', 'Dập mạnh', 'Nhấn', 1.2, (t, s, n) => sweep(s, 38 + 110 * Math.exp(-t * 18)) * Math.exp(-t * 4) + wind(t, s, n, 1800, 0.6) * Math.exp(-t * 26) * 0.8],
  ['boom', 'Bùm trầm', 'Nhấn', 1.8, (t, s, n) => sweep(s, 30 + 60 * Math.exp(-t * 7)) * Math.exp(-t * 2.4) + wind(t, s, n, 240, 0.7) * Math.exp(-t * 5) * 0.6],
  ['punch', 'Cú đấm', 'Nhấn', 0.3, (t, s, n) => sweep(s, 60 + 190 * Math.exp(-t * 40)) * Math.exp(-t * 16) + n() * Math.exp(-t * 70) * 0.5],
  ['heart', 'Tim đập', 'Nhấn', 1, (t) => [0, 0.28].reduce((sum, at, i) => (t < at ? sum : sum + Math.sin(TAU * 52 * (t - at)) * Math.exp(-(t - at) * 15) * (i ? 0.7 : 1)), 0)],
  ['pop', 'Bóc', 'Vui', 0.12, (t, s) => sweep(s, 420 + 900 * t / 0.12) * Math.sin(Math.PI * Math.min(1, t / 0.12)) ** 0.5 * Math.exp(-t * 14)],
  ['boing', 'Nảy', 'Vui', 0.7, (t, s) => sweep(s, 190 + 120 * Math.sin(TAU * 11 * t) * Math.exp(-t * 4) + 160 * t) * Math.exp(-t * 4.5)],
  ['coin', 'Nhặt xu', 'Vui', 0.6, (t) => Math.sign(Math.sin(TAU * (t < 0.08 ? 988 : 1319) * t)) * 0.5 * Math.exp(-Math.max(0, t - 0.08) * 7)],
  ['fail', 'Tụt hứng', 'Vui', 1.3, (t, s, n, k) => { const hz = [311, 294, 277, 261][Math.min(3, Math.floor(k * 4))]; return (sweep(s, hz + 5 * Math.sin(TAU * 6 * t)) + 0.4 * Math.sin(2 * s.phase) + 0.25 * Math.sin(3 * s.phase)) * 0.6 * (1 - k * 0.5) * Math.min(1, ((k * 4) % 1) * 14); }],
  ['ding', 'Ting', 'Thông báo', 1.4, (t) => bell(t, 1180, 3.2) * 0.6],
  ['correct', 'Đúng rồi', 'Thông báo', 0.8, (t) => bell(t, 784, 7) * 0.5 + (t > 0.13 ? bell(t - 0.13, 1175, 5) * 0.6 : 0)],
  ['wrong', 'Sai rồi', 'Thông báo', 0.55, (t) => (Math.sign(Math.sin(TAU * 146 * t)) + Math.sign(Math.sin(TAU * 155 * t))) * 0.3 * Math.exp(-Math.max(0, t - 0.4) * 30)],
  ['click', 'Bấm nút', 'Thông báo', 0.06, (t, s, n) => (Math.sin(TAU * 1900 * t) * 0.7 + n() * 0.5) * Math.exp(-t * 130)],
  ['shutter', 'Chụp ảnh', 'Đời thường', 0.32, (t, s, n) => [0, 0.12].reduce((sum, at, i) => (t < at ? sum : sum + n() * Math.exp(-(t - at) * (i ? 60 : 90))), 0) * 0.8],
  ['typing', 'Gõ phím', 'Đời thường', 1.2, (t, s, n) => { const at = [0, 0.13, 0.24, 0.42, 0.53, 0.66, 0.85, 0.96].findLast((x) => x <= t); return (n() * 0.7 + Math.sin(TAU * 2300 * (t - at)) * 0.3) * Math.exp(-(t - at) * 110); }],
  ['tick', 'Tích tắc', 'Đời thường', 2, (t) => { const at = Math.floor(t * 2) / 2; return Math.sin(TAU * (Math.floor(t * 2) % 2 ? 1700 : 2300) * (t - at)) * Math.exp(-(t - at) * 90); }],
  ['static', 'Rè máy', 'Đời thường', 0.5, (t, s, n) => (Math.sin(TAU * 60 * t) > -0.2 ? n() : 0) * 0.45 * (Math.sin(TAU * 17 * t) > 0 ? 1 : 0.3)],
];

export const SFX = LIST.map(([id, name, group, lengthSec]) => ({ id, name, group, lengthSec }));

// Mẫu âm thanh một kênh, đỉnh 0,85, hai đầu vuốt về 0 để không có tiếng lách cách.
export function synth(id) {
  const [, , , lengthSec, voice] = LIST.find(([key]) => key === id);
  const out = new Float32Array(Math.round(lengthSec * SFX_RATE));
  const state = { low: 0, band: 0 };
  const noise = random(id.length * 7919 + id.charCodeAt(0));
  let peak = 1e-6;
  for (let i = 0; i < out.length; i += 1) {
    out[i] = voice(i / SFX_RATE, state, noise, i / out.length);
    peak = Math.max(peak, Math.abs(out[i]));
  }
  const edge = Math.round(SFX_RATE * 0.004);
  for (let i = 0; i < out.length; i += 1) out[i] *= (0.85 / peak) * Math.min(1, (i + 1) / Math.min(edge, 44), (out.length - i) / edge);
  return out;
}

// WAV 16 bit một kênh: tua đúng chỗ và mọi trình duyệt đọc được.
export function wavBytes(samples, rate) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const word = (at, text) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  word(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return view.buffer;
}
