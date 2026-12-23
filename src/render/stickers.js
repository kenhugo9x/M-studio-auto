// Nhãn dán vẽ bằng công thức, nét ở mọi cỡ và không cần mạng. Mỗi hàm vẽ trong ô 100×100, gốc ở giữa.
const TAU = Math.PI * 2;
const GOLD = '#F5C542';
const INK = '#0B0B0D';
const RED = '#FF3B4E';

function shape(c, draw, fill, { line = '#FFFFFF', width = 5 } = {}) {
  c.beginPath();
  draw(c);
  c.lineJoin = c.lineCap = 'round';
  if (width) { c.strokeStyle = line; c.lineWidth = width * 2; c.stroke(); }
  if (fill) { c.fillStyle = fill; c.fill(); }
}
const poly = (points) => (c) => { points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
const star = (tips, outer, inner, turn = -Math.PI / 2) => poly(Array.from({ length: tips * 2 }, (_, i) => {
  const r = i % 2 ? inner : outer;
  const a = turn + (i * Math.PI) / tips;
  return [r * Math.cos(a), r * Math.sin(a)];
}));
const heart = (c) => { c.moveTo(0, 36); c.bezierCurveTo(-58, -2, -36, -46, 0, -18); c.bezierCurveTo(36, -46, 58, -2, 0, 36); c.closePath(); };
const stroke = (c, draw, color, width) => {
  c.lineJoin = c.lineCap = 'round';
  for (const [tone, w] of [['#FFFFFF', width + 7], [color, width]]) { c.beginPath(); draw(c); c.strokeStyle = tone; c.lineWidth = w; c.stroke(); }
};
const words = (c, text, x, y, size, color, max = 80) => {
  c.font = `600 ${size}px "Be Vietnam Pro", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.fillText(text, x, y, max);
};
const pill = (text, back, ink, icon = null) => (c) => {
  shape(c, (q) => q.roundRect(-44, -15, 88, 30, 15), back, { width: 3 });
  words(c, text, icon ? 7 : 0, 1, 13.5, ink, icon ? 62 : 78);
  if (icon) icon(c);
};

export const STICKERS = [
  ['heart', 'Trái tim', (c) => shape(c, heart, RED)],
  ['star', 'Ngôi sao', (c) => shape(c, star(5, 42, 19), GOLD)],
  ['sparkle', 'Lấp lánh', (c) => { for (const [x, y, r] of [[-8, 6, 34], [28, -26, 16], [30, 28, 11]]) { c.save(); c.translate(x, y); shape(c, star(4, r, r * 0.26), GOLD, { width: 3 }); c.restore(); } }],
  ['burst', 'Nổ bung', (c) => { shape(c, star(12, 44, 30), RED); words(c, 'WOW', 0, 1, 23, '#FFFFFF', 52); }],
  ['sale', 'Giảm giá', (c) => { shape(c, star(16, 44, 37), GOLD); words(c, 'SALE', 0, 1, 23, INK, 60); }],
  ['new', 'Mới', (c) => { c.rotate(-0.16); shape(c, (q) => q.roundRect(-38, -18, 76, 36, 8), RED); words(c, 'MỚI', 0, 1, 25, '#FFFFFF', 64); }],
  ['follow', 'Theo dõi', pill('+ Theo dõi', RED, '#FFFFFF')],
  ['like', 'Thả tim nhé', pill('Thả tim nhé', '#FFFFFF', INK, (c) => { c.translate(-32, 0); c.scale(0.2, 0.2); shape(c, heart, RED, { width: 0 }); })],
  ['bell', 'Bật chuông', pill('Bật thông báo', GOLD, INK)],
  ['live', 'Đang quay', pill('ĐANG QUAY', '#1E1E23', '#FFFFFF', (c) => shape(c, (q) => q.arc(-32, 0, 5.5, 0, TAU), RED, { width: 0 }))],
  ['arrow', 'Mũi tên cong', (c) => stroke(c, (q) => { q.moveTo(-34, 24); q.quadraticCurveTo(-22, -34, 30, -14); q.moveTo(12, -32); q.lineTo(31, -13); q.lineTo(8, 1); }, GOLD, 8)],
  ['pointer', 'Chỉ xuống', (c) => { for (const y of [-22, 2, 26]) stroke(c, (q) => { q.moveTo(-26, y - 9); q.lineTo(0, y + 9); q.lineTo(26, y - 9); }, GOLD, 8); }],
  ['ring', 'Khoanh tròn', (c) => stroke(c, (q) => { q.ellipse(0, 0, 40, 28, -0.12, -2.2, 3.9); q.quadraticCurveTo(-26, -34, 6, -33); }, RED, 6)],
  ['underline', 'Gạch chân', (c) => stroke(c, (q) => { q.moveTo(-40, -2); q.quadraticCurveTo(0, -14, 40, -6); q.quadraticCurveTo(0, 0, -24, 12); q.quadraticCurveTo(6, 6, 30, 10); }, GOLD, 6)],
  ['check', 'Đúng', (c) => { shape(c, (q) => q.arc(0, 0, 38, 0, TAU), '#2FB45A'); c.beginPath(); c.moveTo(-18, 2); c.lineTo(-5, 15); c.lineTo(20, -14); c.strokeStyle = '#FFFFFF'; c.lineWidth = 10; c.stroke(); }],
  ['cross', 'Sai', (c) => { shape(c, (q) => q.arc(0, 0, 38, 0, TAU), RED); c.beginPath(); c.moveTo(-14, -14); c.lineTo(14, 14); c.moveTo(14, -14); c.lineTo(-14, 14); c.strokeStyle = '#FFFFFF'; c.lineWidth = 10; c.stroke(); }],
  ['bubble', 'Bong bóng thoại', (c) => { shape(c, (q) => { q.ellipse(0, -8, 42, 28, 0, 0.62 * Math.PI, 2.5 * Math.PI); q.lineTo(-24, 40); q.closePath(); }, '#FFFFFF', { line: INK, width: 2.5 }); for (const x of [-16, 0, 16]) shape(c, (q) => q.arc(x, -8, 4, 0, TAU), INK, { width: 0 }); }],
  ['thought', 'Suy nghĩ', (c) => { shape(c, (q) => { for (const [x, y, r] of [[-22, -8, 17], [-4, -20, 20], [20, -12, 18], [4, 0, 19], [-20, 27, 6], [-32, 39, 3.5]]) { q.moveTo(x + r, y); q.arc(x, y, r, 0, TAU); } }, '#FFFFFF', { line: INK, width: 2.5 }); }],
  ['crown', 'Vương miện', (c) => { shape(c, poly([[-38, 26], [-42, -18], [-20, 4], [0, -30], [20, 4], [42, -18], [38, 26]]), GOLD); for (const [x, y] of [[-42, -20], [0, -32], [42, -20], [0, 14]]) shape(c, (q) => q.arc(x, y, 5, 0, TAU), RED, { width: 0 }); }],
  ['bolt', 'Tia sét', (c) => shape(c, poly([[10, -44], [-24, 6], [-3, 6], [-12, 44], [24, -10], [3, -10]]), GOLD)],
  ['fire', 'Ngọn lửa', (c) => { shape(c, (q) => { q.moveTo(0, 42); q.bezierCurveTo(-46, 40, -34, -2, -14, -14); q.bezierCurveTo(-12, -2, -4, 0, -2, -2); q.bezierCurveTo(-6, -22, 2, -36, 14, -44); q.bezierCurveTo(12, -22, 38, -8, 34, 16); q.bezierCurveTo(32, 34, 18, 42, 0, 42); }, '#FF6A1A'); shape(c, (q) => { q.moveTo(2, 38); q.bezierCurveTo(-24, 36, -16, 10, 2, 2); q.bezierCurveTo(4, 12, 20, 18, 18, 28); q.bezierCurveTo(16, 36, 10, 38, 2, 38); }, '#FFD84A', { width: 0 }); }],
  ['sun', 'Mặt trời', (c) => { shape(c, star(12, 44, 28), '#FFB020'); shape(c, (q) => q.arc(0, 0, 23, 0, TAU), '#FFE27A', { width: 0 }); }],
  ['flower', 'Bông hoa', (c) => { shape(c, (q) => { for (let i = 0; i < 6; i += 1) { const a = (i * TAU) / 6; q.moveTo(22 * Math.cos(a) + 17, 22 * Math.sin(a)); q.arc(22 * Math.cos(a), 22 * Math.sin(a), 17, 0, TAU); } }, '#FF9BB8'); shape(c, (q) => q.arc(0, 0, 13, 0, TAU), GOLD, { width: 0 }); }],
  ['frame', 'Khung máy quay', (c) => { stroke(c, (q) => { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { q.moveTo(x * 42, y * 18); q.lineTo(x * 42, y * 34); q.lineTo(x * 24, y * 34); } }, INK, 3.5); shape(c, (q) => q.arc(-26, -20, 4.5, 0, TAU), RED, { width: 0 }); words(c, 'REC', -9, -19.5, 11, '#FFFFFF', 26); }],
].map(([id, name, draw]) => ({ id, name, draw }));

export const EMOJI = [...'😀😂🤣😍🥰😘😎🤩😭😱😡🤔🙄😴🥳🤯😇😈👻💀👍👎👏🙏💪👉👇✌🤝👀❤💔💯🔥✨🎉🎁🎂🌸🌈☀🌙⭐🐱🐶🦊🍜☕🍻✈🏖🚗🏍📍📸🎬🎵🛒💰⚡'];

const SIDE = 640;

function sheet() {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: SIDE, height: SIDE });
  return canvas;
}

export function drawSticker({ draw }, canvas = sheet()) {
  const c = canvas.getContext('2d');
  c.setTransform(canvas.width / 100, 0, 0, canvas.height / 100, canvas.width / 2, canvas.height / 2);
  c.clearRect(-50, -50, 100, 100);
  draw(c);
  c.setTransform(1, 0, 0, 1, 0, 0);
  return canvas;
}

// Biểu tượng cảm xúc lấy hình từ phông của máy, lưu thành ảnh nên video xuất ra giống hệt Preview.
export function drawEmoji(text) {
  const canvas = sheet();
  const c = canvas.getContext('2d');
  c.font = `${SIDE * 0.76}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(`${text}\uFE0F`, SIDE / 2, SIDE * 0.54);
  return canvas;
}
