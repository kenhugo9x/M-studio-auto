// Hoạt ảnh vào, ra và lặp của clip, lớp phủ; hoạt ảnh lặp của chữ.
import { EXITS, LOOP_SEC, LOOPS, PHASES } from '../../core/animation/motions.js';
import { duration } from '../../core/timeline/time.js';
import { patchItem, spanOf } from '../../core/timeline/layer-tools.js';
import { el, formatLength } from '../dom.js';
import { check, choices, row, slider } from '../fields.js';
import { hasRhythm, loopLink } from '../../core/timeline/rhythm.js';
import { warnings } from '../report.js';

const PEEK_SEC = 0.6;
const seconds = (v) => formatLength(v);

const spanFor = (p, item) => (item.source ? item.timeRange : spanOf(p, item));

function play({ player }, item, part, length) {
  const { startSec, endSec } = spanFor(player.project, item);
  player.preview(part === 'exit' ? { startSec: Math.max(startSec, endSec - length - PEEK_SEC), endSec } : { startSec, endSec: Math.min(endSec, startSec + length + PEEK_SEC) });
}

export function loopFields(context, item, wrap) {
  const { store } = context;
  const { preset, periodSec, onBeat = false } = item.loop ?? item.motion.loop;
  return [
    el('h3', { textContent: 'Lặp suốt' }),
    choices('Lặp suốt', [['none', 'Không'], ...Object.entries(LOOPS)], preset, (value) => {
      const next = { preset: value, periodSec: LOOP_SEC[value] ?? 1, onBeat: hasRhythm(store.project) && Boolean(loopLink(value).onBeat) };
      if (store.edit((p) => patchItem(p, item.id, wrap(next)), warnings) && value !== 'none') play(context, item, 'loop', Math.min(3, next.periodSec * 2));
    }),
    preset !== 'none' && store.project.beatMarkers.length > 1 && check('motion-beat', 'Theo beat của nhạc', onBeat, (on) => store.edit((p) => patchItem(p, item.id, wrap({ onBeat: on })), warnings)),
    preset !== 'none' && !onBeat && row(slider(store, { id: 'motion-loop', label: 'Mỗi nhịp', value: periodSec, min: 0.2, max: 10, step: 0.1, show: seconds }, (p, v) => patchItem(p, item.id, wrap({ periodSec: v })))),
  ];
}

export function motionPanel(context, item) {
  const { store } = context;
  const span = spanFor(store.project, item);
  const longest = Math.min(5, Math.max(0.2, item.source ? duration(item) : span.endSec - span.startSec));
  const phase = (part, label, names) => {
    const now = item.motion[part];
    return [
      el('h3', { textContent: label }),
      choices(label, [['none', 'Không'], ...Object.entries(names)], now.preset, (preset) => {
        const durationSec = preset === 'none' ? 0 : now.durationSec || Math.min(0.6, longest);
        if (store.edit((p) => patchItem(p, item.id, { motion: { [part]: { preset, durationSec } } }), warnings) && preset !== 'none') play(context, item, part, durationSec);
      }),
      now.preset !== 'none' && row(slider(store, { id: `motion-${part}`, label: 'Trong', value: now.durationSec, min: 0.1, max: longest, step: 0.1, show: seconds }, (p, v) => patchItem(p, item.id, { motion: { [part]: { durationSec: v } } }))),
    ];
  };
  return [...phase('enter', 'Lúc hiện ra', PHASES), ...phase('exit', 'Lúc biến mất', EXITS), ...loopFields(context, item, (loop) => ({ motion: { loop } }))];
}
