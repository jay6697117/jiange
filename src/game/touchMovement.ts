const DRAG_THRESHOLD = 8;
const AXIS_SLOPE = Math.tan(Math.PI / 18);

export function touchDirection(dx: number, dy: number): { x: number; y: number } | null {
  const length = Math.hypot(dx, dy);
  if (length < DRAG_THRESHOLD) return null;
  if (Math.abs(dy) <= Math.abs(dx) * AXIS_SLOPE) return { x: Math.sign(dx), y: 0 };
  if (Math.abs(dx) <= Math.abs(dy) * AXIS_SLOPE) return { x: 0, y: Math.sign(dy) };
  return { x: dx / length, y: dy / length };
}
