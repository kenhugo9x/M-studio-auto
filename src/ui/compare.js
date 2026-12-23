// So sánh Trước/Sau ngay trên Preview, có vạch kéo ngang.
import { $, el, icon } from './dom.js';

export class Compare {
  constructor(stage, player) {
    this.player = player;
    this.button = $('compare');
    this.button.append(icon('compare'));
    this.knob = el('i', { role: 'slider', tabIndex: 0, ariaLabel: 'Kéo vạch so sánh Trước và Sau', ariaValueMin: 0, ariaValueMax: 100 });
    this.line = el('div', { id: 'compare-line', hidden: true }, el('b', { textContent: 'Trước' }), el('b', { textContent: 'Sau' }), this.knob);
    stage.append(this.line);
    this.button.onclick = () => this.set(player.compare === null ? 0.5 : null);
    this.knob.onpointerdown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.knob.setPointerCapture(e.pointerId);
      this.knob.onpointermove = (m) => {
        const box = player.canvas.getBoundingClientRect();
        this.set(Math.min(1, Math.max(0, (m.clientX - box.left) / box.width)));
      };
    };
    this.knob.onpointerup = this.knob.onpointercancel = () => { this.knob.onpointermove = null; };
    this.knob.onkeydown = (e) => {
      const step = { ArrowLeft: -0.05, ArrowRight: 0.05 }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      this.set(Math.min(1, Math.max(0, player.compare + step)));
    };
    new ResizeObserver(() => this.update()).observe(player.canvas);
    this.update();
  }

  set(value) {
    this.player.compare = value;
    this.update();
    this.player.draw();
  }

  update() {
    const { canvas, compare } = this.player;
    this.button.setAttribute('aria-pressed', compare !== null);
    this.line.hidden = compare === null;
    if (compare === null) return;
    this.knob.setAttribute('aria-valuenow', Math.round(compare * 100));
    Object.assign(this.line.style, { left: `${canvas.offsetLeft + canvas.clientWidth * compare}px`, top: `${canvas.offsetTop}px`, height: `${canvas.clientHeight}px` });
  }
}
