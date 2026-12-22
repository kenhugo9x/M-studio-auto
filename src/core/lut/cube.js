// Đọc LUT 3D định dạng .cube (Adobe/DaVinci Resolve).
export class CubeError extends Error {}

export function parseCube(text) {
  let size = 0;
  let title = '';
  const values = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const [head, ...rest] = line.split(/\s+/);
    if (head === 'TITLE') title = line.slice(5).trim().replace(/^"|"$/g, '');
    else if (head === 'LUT_3D_SIZE') {
      size = Number(rest[0]);
      if (!Number.isInteger(size) || size < 2 || size > 65) throw new CubeError('Kích thước LUT phải từ 2 đến 65.');
    } else if (head === 'LUT_1D_SIZE') throw new CubeError('Chỉ hỗ trợ LUT 3D, tệp này là LUT 1D.');
    else if (head === 'DOMAIN_MIN' || head === 'DOMAIN_MAX') {
      const wanted = head === 'DOMAIN_MIN' ? 0 : 1;
      if (rest.some((v) => Number(v) !== wanted)) throw new CubeError('Chỉ hỗ trợ LUT có miền giá trị từ 0 đến 1.');
    } else if (/^[-+.\d]/.test(head)) {
      const rgb = [head, ...rest].map(Number);
      if (rgb.length !== 3 || rgb.some((v) => !Number.isFinite(v))) throw new CubeError('Tệp LUT có dòng số liệu hỏng.');
      values.push(...rgb, 1);
    }
  }
  if (!size) throw new CubeError('Tệp này không phải LUT 3D .cube.');
  if (values.length !== size ** 3 * 4) throw new CubeError('Tệp LUT thiếu hoặc thừa số liệu.');
  return { size, title, data: new Float32Array(values) };
}
