// Giá trị mặc định dùng chung khi tạo mới và khi nâng dự án cũ.
export const COLOR_KEYS = ['brightness', 'contrast', 'saturation', 'temp', 'highlights', 'shadows', 'sharpen', 'vignette', 'grain'];

export const defaultColor = () => Object.fromEntries(COLOR_KEYS.map((key) => [key, 0]));
export const defaultMask = () => ({
  type: 'none', x: 0.5, y: 0.5, width: 0.6, height: 0.6, rotation: 0, feather: 0.1, roundness: 0, invert: false,
});
export const defaultChroma = () => ({ color: '#00FF00', similarity: 0.35, feather: 0.15, spill: 0.5 });
export const defaultPerson = () => ({ edge: 0.5, feather: 0.35 });
export const fullCrop = () => ({ x: 0, y: 0, width: 1, height: 1 });

// Các chỉnh sửa trên chính khung hình của một đoạn hoặc một lớp chồng.
export const defaultPicture = () => ({
  crop: fullCrop(), rotate: 0, flipH: false, flipV: false, mask: defaultMask(), chroma: null, color: defaultColor(),
});

export const centered = (values = {}) => ({ position: { x: 0.5, y: 0.5 }, scale: 1, rotation: 0, opacity: 1, ...values });

export const defaultTextStyle = () => ({
  fontFamily: 'Be Vietnam Pro', sizePx: 110, color: '#FFFFFF', strokeColor: '#000000', strokePx: 5, align: 'center',
  shadow: { color: '#000000', opacity: 0, blurPx: 12, offsetPx: 6 },
  background: { color: '#000000', opacity: 0, radiusPx: 20, paddingPx: 24 },
});

// Cạnh ngắn, tốc độ khung hình và khoảng cách giữa hai khung chính của tệp xuất.
export const DEFAULT_OUTPUT = { resolution: 1080, fps: 30, keyEverySec: 2 };

export const DEFAULT_BACKGROUND = { type: 'color', color: '#000000' };

export const ASPECTS = {
  '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080], '4:5': [1080, 1350],
};
export const aspectOf = ({ width, height }) =>
  Object.keys(ASPECTS).find((key) => ASPECTS[key][0] === width && ASPECTS[key][1] === height) ?? null;

const EASING = [
  { id: 'ease_smooth', name: 'Mượt', type: 'cubicBezier', points: [0.42, 0, 0.58, 1] },
  { id: 'ease_out', name: 'Chậm dần', type: 'cubicBezier', points: [0.16, 1, 0.3, 1] },
  { id: 'ease_in', name: 'Nhanh dần', type: 'cubicBezier', points: [0.7, 0, 0.84, 0] },
  { id: 'ease_hold', name: 'Giữ rồi nhảy', type: 'hold', points: null },
  { id: 'ease_linear', name: 'Đều', type: 'linear', points: null },
];

// Bổ sung đường cong còn thiếu; đường thẳng luôn đứng cuối vì các mẫu chữ lấy nó làm chuyển động ra.
export function withEasing(list) {
  const missing = EASING.filter((e) => !list.some((x) => x.id === e.id || (x.type === e.type && e.type !== 'cubicBezier')));
  const linear = [...list, ...missing].filter((e) => e.type === 'linear');
  return [...list, ...missing].filter((e) => e.type !== 'linear').concat(linear);
}

// Dự án trống của luồng Manual: không đoạn, không nhạc, không mốc nhịp.
export function emptyProject(id, now, name = 'Dự án mới') {
  const track = (type, title, order) => ({
    id: `track_${type}`, type, name: title, order, locked: false, hidden: false, muted: false, itemIds: [],
  });
  return {
    schemaVersion: 5, id, name, mode: 'manual', template: null, createdAt: now, updatedAt: now, revision: 0,
    settings: {
      width: 1080, height: 1920, fps: 30, sampleRate: 48000, maxDurationSec: 300, uiMode: 'pro',
      background: { ...DEFAULT_BACKGROUND },
      ripple: { snapTo: 'beat', maxAbsorbSec: 0.5, minSegmentSec: 0.1 }, preview: { proxyHeight: 540, abLoop: null },
    },
    media: [], beatMarkers: [], markers: [], segments: [],
    tracks: [track('effect', 'Hiệu ứng', 0), track('text', 'Chữ', 1), track('overlay', 'Lớp phủ', 2), track('video', 'Video', 3), track('audio', 'Âm thanh', 4)],
    transitions: [], textAnimations: [], overlays: [], effects: [], keyframes: [], easing: withEasing([]), audioClips: [],
    lut: { globalLutId: null, globalIntensity: 1, items: [] },
    export: {
      engine: 'auto', container: 'mp4', videoCodec: 'avc1.640028', videoBitrate: 12000000, audioCodec: 'mp4a.40.2', audioBitrate: 192000,
      ...DEFAULT_OUTPUT, watermark: { style: 'mark', corner: 'topRight', opacity: 0.3 },
    },
  };
}
