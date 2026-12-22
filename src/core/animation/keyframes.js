// Nội suy keyframe và đường cong easing.

const curve = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;

export function ease(easing, x) {
  const t = Math.min(1, Math.max(0, x));
  if (!easing || easing.type === 'linear') return t;
  if (easing.type === 'hold') return t < 1 ? 0 : 1;
  const [x1, y1, x2, y2] = easing.points;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (curve(x1, x2, mid) < t) low = mid;
    else high = mid;
  }
  return curve(y1, y2, (low + high) / 2);
}

export const easingOf = (p, id) => p.easing.find((e) => e.id === id);

export function valueAt(p, targetId, property, timeSec, fallback) {
  const keys = p.keyframes
    .filter((k) => k.targetId === targetId && k.property === property)
    .sort((a, b) => a.timeSec - b.timeSec);
  if (!keys.length) return fallback;
  if (timeSec <= keys[0].timeSec) return keys[0].value;
  const next = keys.findIndex((k) => k.timeSec > timeSec);
  if (next < 0) return keys.at(-1).value;
  const a = keys[next - 1];
  const b = keys[next];
  const t = ease(easingOf(p, a.easingId), (timeSec - a.timeSec) / (b.timeSec - a.timeSec));
  return a.value + (b.value - a.value) * t;
}

export function transformAt(p, target, timeSec) {
  const { position, scale, rotation, opacity } = target.transform;
  const at = (property, fallback) => valueAt(p, target.id, property, timeSec, fallback);
  return {
    x: at('position.x', position.x), y: at('position.y', position.y),
    scale: at('scale', scale), rotation: at('rotation', rotation), opacity: at('opacity', opacity),
  };
}
