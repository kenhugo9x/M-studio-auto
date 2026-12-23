// Âm thanh do app tự tạo: ghi âm và hiệu ứng, lưu thành WAV để Preview và bộ xuất tua đúng chỗ.
import { SFX_RATE, synth, wavBytes } from '../core/audio/sfx.js';
import { importFile } from './import.js';

const RECORD_RATE = 48000;

export const wavMedia = (samples, rate, name) => importFile(new File([wavBytes(samples, rate)], name, { type: 'audio/wav' }), ['audio']);
export const sfxMedia = ({ id, name }) => wavMedia(synth(id), SFX_RATE, name);

export async function decodeRecording(blob) {
  const audio = await new OfflineAudioContext(1, 1, RECORD_RATE).decodeAudioData(await blob.arrayBuffer());
  const samples = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c += 1) audio.getChannelData(c).forEach((v, i) => { samples[i] += v / audio.numberOfChannels; });
  return { samples, rate: RECORD_RATE };
}

const REASONS = {
  NotAllowedError: 'Chưa được phép dùng micro. Chạm biểu tượng cạnh địa chỉ web, hoặc vào Cài đặt ứng dụng, bật quyền Micro rồi thử lại.',
  NotFoundError: 'Máy này không có micro.',
  NotReadableError: 'Micro đang được app khác dùng. Hãy đóng app đó rồi thử lại.',
};

export class Recorder {
  async open() {
    if (!navigator.mediaDevices?.getUserMedia || !('MediaRecorder' in globalThis)) throw new Error('Trình duyệt này không ghi âm được. Hãy mở app bằng Chrome hoặc Edge bản mới.');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    } catch (error) {
      throw new Error(REASONS[error.name] ?? `Không mở được micro: ${error.message}`);
    }
    this.context = new AudioContext();
    this.meter = this.context.createAnalyser();
    this.meter.fftSize = 1024;
    this.context.createMediaStreamSource(this.stream).connect(this.meter);
    this.wave = new Float32Array(this.meter.fftSize);
  }

  // Độ to hiện tại, 0 đến 1.
  get level() {
    if (!this.meter) return 0;
    this.meter.getFloatTimeDomainData(this.wave);
    return Math.min(1, Math.sqrt(this.wave.reduce((sum, v) => sum + v * v, 0) / this.wave.length) * 4);
  }

  start() {
    this.parts = [];
    this.recorder = new MediaRecorder(this.stream);
    this.recorder.ondataavailable = ({ data }) => { if (data.size) this.parts.push(data); };
    return new Promise((resolve) => { this.recorder.onstart = resolve; this.recorder.start(1000); });
  }

  stop() {
    return new Promise((resolve) => {
      this.recorder.onstop = () => resolve(new Blob(this.parts, { type: this.recorder.mimeType }));
      this.recorder.stop();
    });
  }

  close() {
    if (this.recorder?.state === 'recording') { this.recorder.onstop = null; this.recorder.stop(); }
    this.stream?.getTracks().forEach((track) => track.stop());
    this.context?.close();
    this.stream = this.context = this.meter = null;
  }
}
