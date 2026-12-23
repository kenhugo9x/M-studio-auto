// Thông số của tệp xuất ra: kích thước, tốc độ khung hình, level H.264 và bitrate.
// Dự án luôn dựng trên khung gốc cạnh ngắn 1080; bản xuất chỉ phóng to, thu nhỏ khung đó.
import { round } from '../timeline/time.js';

export const RESOLUTIONS = [[720, '720p'], [1080, '1080p'], [2160, '4K']];
export const FRAME_RATES = [[15, '15fps'], [25, '25fps PAL'], [30, '30fps'], [60, '60fps']];

// Giới hạn của chuẩn H.264 (bảng A-1): macroblock mỗi khung, macroblock mỗi giây.
// Level 4.0 là mức mặc định của app; chỉ lên mức cao hơn khi khung hình thật sự cần.
const LEVELS = [
  ['28', 8192, 245760], ['2a', 8704, 522240], ['32', 22080, 589824], ['33', 36864, 983040], ['34', 36864, 2073600],
];

export function levelFor(width, height, fps) {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  return (LEVELS.find(([, frame, second]) => blocks <= frame && blocks * fps <= second) ?? LEVELS.at(-1))[0];
}

const even = (x) => Math.round(x / 2) * 2;

export function outputOf(p, { resolution = p.export.resolution, fps = p.export.fps } = {}) {
  const { width: w, height: h } = p.settings;
  const scale = resolution / Math.min(w, h);
  const [width, height] = [even(w * scale), even(h * scale)];
  // Bitrate trong dự án tính cho 1080p30. Khung lớn hoặc dày hơn cần thêm, nhưng không tăng đều theo số điểm ảnh.
  const share = ((resolution / 1080) ** 1.5) * ((fps / 30) ** 0.6);
  return {
    width, height, fps, codec: `${p.export.videoCodec.slice(0, -2)}${levelFor(width, height, fps)}`,
    bitrate: Math.round((p.export.videoBitrate * share) / 1e5) * 1e5,
  };
}

// Dự án nhìn theo lưới khung của bản xuất. Điểm cắt, beat và tiếng giữ nguyên số giây, chỉ lưới lấy khung đổi.
export const forExport = (p) => (p.settings.fps === p.export.fps ? p : { ...p, settings: { ...p.settings, fps: p.export.fps } });

export const outputBytes = (p, seconds) => ((outputOf(p).bitrate + p.export.audioBitrate) * seconds) / 8;

// Tên tệp theo gói hoặc tên dự án, tỉ lệ khung và độ dài.
export function suggestName(p, packName = null) {
  const total = p.segments.at(-1)?.timeRange.endSec ?? 0;
  const { width, height } = p.settings;
  const divide = (a, b) => (b ? divide(b, a % b) : a);
  const unit = divide(width, height);
  const { resolution, fps } = p.export;
  return [packName ?? p.name, `${width / unit}x${height / unit}`, `${Math.round(round(total))}s`, `${resolution === 2160 ? '4K' : `${resolution}p`}${fps}`].join('_');
}
