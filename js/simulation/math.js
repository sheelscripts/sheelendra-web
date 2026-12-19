export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function lerp(start, end, t) {
  return start + (end - start) * t;
}

export function easeOutCubic(t) {
  const inverse = 1 - clamp(t, 0, 1);
  return 1 - inverse * inverse * inverse;
}

export function easeInOutQuad(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

export function wrapAngle(angle) {
  let wrapped = angle;

  while (wrapped > Math.PI) {
    wrapped -= Math.PI * 2;
  }

  while (wrapped < -Math.PI) {
    wrapped += Math.PI * 2;
  }

  return wrapped;
}

export function dist2(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

export function moveLinear(current, target, speed, dt) {
  const delta = target - current;
  const step = speed * dt;
  return Math.abs(delta) <= step ? target : current + (delta > 0 ? step : -step);
}
