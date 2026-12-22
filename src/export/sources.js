// Đọc khung hình và mẫu âm thanh từ tệp gốc theo thứ tự thời gian, chỉ giữ vài khung trong bộ nhớ.
import { ALL_FORMATS, AudioSampleSink, BlobSource, Input, VideoSampleSink } from '../../vendor/mediabunny/mediabunny.min.js';

const JUMP_SEC = 2;
const EPS = 1e-3;

export class ExportError extends Error {}

export class MediaFiles {
  constructor(project, blobs) {
    this.media = new Map(project.media.map((m) => [m.id, m]));
    this.blobs = blobs;
    this.inputs = new Map();
    this.images = new Map();
  }

  input(id) {
    if (!this.inputs.has(id)) this.inputs.set(id, new Input({ source: new BlobSource(this.blobs.get(id)), formats: ALL_FORMATS }));
    return this.inputs.get(id);
  }

  async track(id, kind) {
    const { name } = this.media.get(id);
    let track;
    try {
      const input = this.input(id);
      track = kind === 'video' ? await input.getPrimaryVideoTrack() : await input.getPrimaryAudioTrack();
    } catch {
      throw new ExportError(`Không đọc được tệp "${name}".`);
    }
    if (!track) return null;
    if (!(await track.canDecode())) {
      throw new ExportError(`Máy này không giải mã được ${kind === 'video' ? 'hình' : 'tiếng'} của "${name}". Thử đổi tệp sang MP4 H.264.`);
    }
    return track;
  }

  async image(id) {
    if (!this.images.has(id)) this.images.set(id, await createImageBitmap(this.blobs.get(id)));
    return this.images.get(id);
  }

  close() {
    for (const input of this.inputs.values()) input.dispose();
    for (const image of this.images.values()) image.close();
  }
}

export class FrameReader {
  static async open(files, mediaId) {
    const track = await files.track(mediaId, 'video');
    if (!track) throw new ExportError(`"${files.media.get(mediaId).name}" không có hình.`);
    return new FrameReader(new VideoSampleSink(track));
  }

  constructor(sink) {
    this.sink = sink;
    this.iterator = null;
    this.current = null;
    this.next = null;
    this.first = true;
  }

  // Khung hình đang hiện tại giây `t` của tệp gốc. Khung trả về thuộc quyền bộ đọc, bên ngoài không được đóng.
  async at(t) {
    const time = t + EPS;
    const behind = this.current && time < this.current.timestamp - EPS && !this.first;
    const ahead = this.next && time > this.next.timestamp + JUMP_SEC;
    if (!this.iterator || behind || ahead) await this.restart(time);
    while (this.next && this.next.timestamp <= time) {
      this.current?.close();
      this.current = this.next;
      this.first = false;
      this.next = await this.pull();
    }
    return this.current;
  }

  async restart(time) {
    await this.close();
    this.iterator = this.sink.samples(time);
    this.current = await this.pull();
    // Tệp có thể bắt đầu muộn hơn giây 0; khi đó dùng khung đầu tiên.
    this.first = true;
    this.next = await this.pull();
  }

  async pull() {
    const { value, done } = await this.iterator.next();
    return done ? null : value;
  }

  async close() {
    this.current?.close();
    this.next?.close();
    this.current = this.next = null;
    await this.iterator?.return();
    this.iterator = null;
  }
}

export class PcmReader {
  // Trả về null khi tệp không có tiếng.
  static async open(files, mediaId) {
    const track = await files.track(mediaId, 'audio');
    if (!track) return null;
    return new PcmReader(new AudioSampleSink(track), await track.getSampleRate());
  }

  constructor(sink, rate) {
    this.sink = sink;
    this.rate = rate;
    this.blocks = [];
    this.iterator = null;
    this.done = false;
  }

  // Lấy `count` mẫu từ vị trí `from`; chỗ không có tiếng là khoảng lặng.
  async read(from, count) {
    const out = [new Float32Array(count), new Float32Array(count)];
    const end = from + count;
    if (!this.iterator || from < this.start) await this.restart(from);
    while (!this.done && (this.blocks.at(-1)?.end ?? -Infinity) < end) await this.pull();
    while (this.blocks.length && this.blocks[0].end <= from) this.start = this.blocks.shift().end;
    for (const block of this.blocks) {
      const a = Math.max(from, block.start);
      const b = Math.min(end, block.end);
      if (b > a) for (let c = 0; c < 2; c += 1) out[c].set(block.channels[c].subarray(a - block.start, b - block.start), a - from);
    }
    return out;
  }

  async restart(from) {
    await this.close();
    this.start = from;
    this.done = false;
    this.iterator = this.sink.samples(Math.max(0, from / this.rate));
  }

  async pull() {
    const { value, done } = await this.iterator.next();
    if (done) {
      this.done = true;
      return;
    }
    const { numberOfFrames, numberOfChannels, timestamp } = value;
    const channels = [];
    for (let c = 0; c < numberOfChannels; c += 1) {
      channels[c] = new Float32Array(numberOfFrames);
      value.copyTo(channels[c], { planeIndex: c, format: 'f32-planar' });
    }
    value.close();
    // Nối liền khối trước để sai số làm tròn của mốc thời gian không tạo tiếng lách tách.
    const last = this.blocks.at(-1);
    let start = Math.round(timestamp * this.rate);
    if (last && Math.abs(start - last.end) <= 2) start = last.end;
    this.blocks.push({ start, end: start + numberOfFrames, channels: downmix(channels, numberOfFrames) });
  }

  async close() {
    this.blocks = [];
    await this.iterator?.return();
    this.iterator = null;
  }
}

// Âm thanh vòm: kênh giữa và kênh sau cộng vào hai bên, bỏ kênh trầm.
function downmix(channels, frames) {
  if (channels.length === 1) return [channels[0], channels[0]];
  if (channels.length < 6) return [channels[0], channels[1]];
  const [l, r, c, , sl, sr] = channels;
  const out = [new Float32Array(frames), new Float32Array(frames)];
  for (let i = 0; i < frames; i += 1) {
    out[0][i] = (l[i] + 0.707 * c[i] + 0.707 * sl[i]) * 0.6;
    out[1][i] = (r[i] + 0.707 * c[i] + 0.707 * sr[i]) * 0.6;
  }
  return out;
}
