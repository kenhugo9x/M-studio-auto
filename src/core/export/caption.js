// Caption và hashtag gợi ý theo gói đang dùng. Dự án không có gói thì dùng mẫu trung tính.
const PACKS = {
  'beat-15': 'Lên ga, bắt nhịp, đi thôi!',
  'beat-45': 'Càng đi càng cuốn. Bật loa lên nghe gió nhé!',
  'beat-60': 'Đêm xuống, đường dài, tụi mình vẫn chạy.',
  'cinema-15': 'Một khung hình, một chuyến đi.',
  'cinema-45': 'Chuyến đi này, mình quay lại như một thước phim cũ.',
  'cinema-60': 'Mang biển về cho những ngày nhớ biển.',
  'memory-15': 'Vài nét mực, một miền ký ức.',
  'memory-45': 'Lạc vào chốn xưa giữa ngày thường.',
  'memory-60': 'Có những ngày chỉ muốn sống lại thêm một lần.',
  'clean-15': 'Khoan lướt! Xem hết 15 giây này đã.',
  'clean-45': 'Một ngày của mình có gì? Xem cùng nhé!',
  'clean-60': 'Kể bạn nghe một câu chuyện nhỏ.',
  split_flash_doc: 'Một ngày trên đường, ghép lại thành ba khung.',
  torn_paper_sunset: 'Xé một góc hoàng hôn mang về.',
  road_vibrant_ramp: 'Trời xanh, đường dài, cứ thế mà đi.',
  bokeh_text_scatter: 'Có những điều nói ra rồi để gió mang đi.',
  bw_invert_scan: 'Đen trắng trước, rực rỡ sau.',
};
const STYLE_TAGS = {
  beat: ['#phuot', '#xemay', '#batbeat', '#didauchoxa'],
  cinema: ['#dulich', '#cinematic', '#dulichvietnam', '#travel'],
  memory: ['#kyniem', '#cotrang', '#hoainiem', '#camxuc'],
  clean: ['#vlog', '#doisong', '#meohay', '#dailyvlog'],
};
const REEL_TAGS = {
  split_flash_doc: 'cinema', torn_paper_sunset: 'cinema', road_vibrant_ramp: 'beat', bokeh_text_scatter: 'memory', bw_invert_scan: 'clean',
};
const PLAIN = { text: 'Video mới của mình đây, xem cùng nhé!', tags: ['#video', '#vietnam', '#videongan'] };
const NETWORK_TAGS = { tiktok: ['#xuhuong', '#fyp'], facebook: ['#reels'], instagram: ['#reels', '#reelsvietnam'], youtube: ['#shorts'], zalo: [] };

export function captionOf(project) {
  const { packId, lines = [] } = project.template ?? {};
  // Tiêu đề người dùng tự gõ nói đúng về video hơn câu mẫu, nên đứng trước.
  const text = [lines[0], PACKS[packId] ?? PLAIN.text].filter(Boolean).join('\n');
  const tags = PACKS[packId] ? STYLE_TAGS[REEL_TAGS[packId] ?? packId.split('-')[0]] : PLAIN.tags;
  return `${text}\n${tags.join(' ')}`;
}

// Thêm hashtag riêng của từng mạng, bỏ qua thẻ người dùng đã có.
export function withTags(text, network) {
  const known = new Set(text.toLowerCase().match(/#[^\s#]+/g) ?? []);
  const extra = (NETWORK_TAGS[network] ?? []).filter((tag) => !known.has(tag));
  return extra.length ? `${text.trimEnd()} ${extra.join(' ')}`.trim() : text;
}
