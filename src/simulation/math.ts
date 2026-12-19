export interface Point2D {
  x: number;
  y: number;
}

export interface GridCell {
  x: number;
  y: number;
}

export interface RippleEffect {
  x: number;
  y: number;
  age: number;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(start: number, end: number, t: number): number {
  return start + (end - start) * t;
}

export function easeOutCubic(t: number): number {
  const inverse = 1 - clamp(t, 0, 1);
  return 1 - inverse * inverse * inverse;
}

export function easeInOutQuad(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

export function wrapAngle(angle: number): number {
  let wrapped = angle;

  while (wrapped > Math.PI) {
    wrapped -= Math.PI * 2;
  }

  while (wrapped < -Math.PI) {
    wrapped += Math.PI * 2;
  }

  return wrapped;
}

export function dist2(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

export function moveLinear(current: number, target: number, speed: number, dt: number): number {
  const delta = target - current;
  const step = speed * dt;
  return Math.abs(delta) <= step ? target : current + (delta > 0 ? step : -step);
}
