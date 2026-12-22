import { detectBeats } from '../core/audio/beats.js';

self.onmessage = ({ data }) => self.postMessage(detectBeats(data.samples, data.rate));
