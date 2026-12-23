// Mã hóa thật một đoạn ngắn rồi giải mã lại, vì isConfigSupported chỉ là lời hứa của trình duyệt.
const FRAMES = 60;
const QUEUE = 4;
const LIMIT_MS = 30000;
// Main và Baseline ở cùng level với cấu hình chính, dùng khi máy không nhận High.
const PROFILES = ['avc1.4d00', 'avc1.42e0'];

const supported = async (api, config) => {
  try {
    return (await globalThis[api].isConfigSupported(config)).supported === true;
  } catch {
    return false;
  }
};

// Mọi cấu hình máy chạy được: ưu tiên chip mã hóa, rồi tới phần mềm, rồi hạ profile H.264.
export async function videoConfigs({ width, height, fps, bitrate, codec: main }) {
  const base = { width, height, framerate: fps, bitrate, avc: { format: 'avc' } };
  const configs = [];
  for (const hardwareAcceleration of ['prefer-hardware', 'no-preference']) {
    for (const codec of [main, ...PROFILES.map((profile) => profile + main.slice(-2))]) {
      const config = { ...base, codec, hardwareAcceleration };
      if (await supported('VideoEncoder', config)) configs.push(config);
    }
  }
  return configs;
}

// Máy có nhận kích thước và tốc độ này không, và có chạy bằng chip mã hóa không. Chưa mã hóa thử.
export async function canEncode(output) {
  if (!('VideoEncoder' in globalThis)) return { ok: false, hardware: false };
  const [first] = await videoConfigs(output);
  return { ok: Boolean(first), hardware: first?.hardwareAcceleration === 'prefer-hardware' };
}

export const audioConfig = (settings, target) => ({
  codec: target.audioCodec, sampleRate: settings.sampleRate, numberOfChannels: 2, bitrate: target.audioBitrate,
});

const nextEvent = (coder) => new Promise((resolve) => { coder.addEventListener('dequeue', resolve, { once: true }); });

async function encodeVideo(config, fps, source, fail) {
  const canvas = new OffscreenCanvas(config.width, config.height);
  const ctx = canvas.getContext('2d', { alpha: false });
  const chunks = [];
  let description = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      description ??= meta?.decoderConfig ?? null;
      chunks.push(chunk);
    },
    error: fail,
  });
  try {
    encoder.configure(config);
    const began = performance.now();
    for (let i = 0; i < FRAMES; i += 1) {
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#F5C542';
      ctx.fillRect((i / FRAMES) * canvas.width, canvas.height * 0.9, canvas.width / 10, canvas.height / 50);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: i === 0 });
      frame.close();
      while (encoder.encodeQueueSize > QUEUE) await nextEvent(encoder);
    }
    await encoder.flush();
    return { chunks, description, ms: performance.now() - began };
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}

async function countDecoded({ chunks, description }, config, fail) {
  let count = 0;
  const decoder = new VideoDecoder({
    output: (frame) => {
      if (frame.displayWidth === config.width && frame.displayHeight === config.height) count += 1;
      frame.close();
    },
    error: fail,
  });
  try {
    decoder.configure(description);
    for (const chunk of chunks) decoder.decode(chunk);
    await decoder.flush();
    return count;
  } finally {
    if (decoder.state !== 'closed') decoder.close();
  }
}

async function encodeAudio(config, fail) {
  if (!(await supported('AudioEncoder', config))) return false;
  let bytes = 0;
  const encoder = new AudioEncoder({ output: (chunk) => { bytes += chunk.byteLength; }, error: fail });
  try {
    encoder.configure(config);
    const frames = config.sampleRate;
    const data = new Float32Array(frames * 2);
    for (let i = 0; i < frames; i += 1) data[i] = data[i + frames] = Math.sin((i * 440 * 2 * Math.PI) / frames) * 0.2;
    const audio = new AudioData({
      format: 'f32-planar', sampleRate: config.sampleRate, numberOfFrames: frames, numberOfChannels: 2, timestamp: 0, data,
    });
    encoder.encode(audio);
    audio.close();
    await encoder.flush();
    return bytes > 0;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}

// Bộ mã hóa trên một số máy im lặng khi hỏng, nên mỗi bước đều có giới hạn thời gian.
function guarded(run) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Bộ mã hóa không phản hồi')), LIMIT_MS);
    run(reject).then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

export async function runSelfTest(output, settings, target, source) {
  if (!('VideoEncoder' in globalThis)) return { ok: false, reason: 'Trình duyệt này không có WebCodecs' };
  const [config] = await videoConfigs(output);
  if (!config) return { ok: false, reason: `Máy không mã hóa được H.264 ở ${output.width}×${output.height}, ${output.fps}fps` };
  let audio = false;
  try {
    audio = await guarded((fail) => encodeAudio(audioConfig(settings, target), fail));
  } catch {
    audio = false;
  }
  try {
    const encoded = await guarded((fail) => encodeVideo(config, output.fps, source, fail));
    const decoded = await guarded((fail) => countDecoded(encoded, config, fail));
    return {
      ok: decoded === FRAMES,
      reason: decoded === FRAMES ? null : `Chỉ đọc lại được ${decoded}/${FRAMES} khung`,
      codec: config.codec,
      hardware: config.hardwareAcceleration === 'prefer-hardware',
      fps: (FRAMES * 1000) / encoded.ms,
      audio,
    };
  } catch (error) {
    return { ok: false, reason: error.message, codec: config.codec, audio };
  }
}
