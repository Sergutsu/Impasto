/**
 * Procedurally generates a brush "stamp" mask: a soft white radial mound with
 * bristle grooves carved out (via destination-out) and fine speckle texture.
 *
 * The grooves run parallel to the X axis of the mask; the paint engine rotates
 * the mask to align them with the stroke direction, producing visible bristle
 * hairs. White = maximum paint, carved grooves = minimum paint (both in colour
 * and in the height channel, since the same mask drives both).
 */
export function createBrushStamp(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const r = size / 2;

  // Soft radial mound (alpha falloff).
  const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, r);
  g.addColorStop(0.00, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.96)');
  g.addColorStop(0.72, 'rgba(255,255,255,0.62)');
  g.addColorStop(0.88, 'rgba(255,255,255,0.22)');
  g.addColorStop(1.00, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Carve bristle grooves (parallel to X axis) -> thin paint -> grooves.
  ctx.globalCompositeOperation = 'destination-out';
  const grooves = 16;
  for (let i = 0; i < grooves; i++) {
    const y = ((i + 0.5) / grooves) * size;
    const len = (0.55 + Math.random() * 0.45) * size;
    const x0 = cx - len / 2;
    const thick = 1 + Math.random() * 2.6;
    const alpha = 0.22 + Math.random() * 0.4;
    ctx.fillStyle = `rgba(0,0,0,${alpha})`;
    ctx.fillRect(x0, y - thick / 2, len, thick);
  }

  // Fine hair speckle near the edges for organic texture.
  for (let i = 0; i < 120; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rr = r * (0.45 + Math.random() * 0.55);
    const x = cx + Math.cos(ang) * rr;
    const y = cx + Math.sin(ang) * rr;
    const s = 0.5 + Math.random() * 1.4;
    ctx.fillStyle = `rgba(0,0,0,${0.18 + Math.random() * 0.5})`;
    ctx.fillRect(x - s / 2, y - s / 2, s, s);
  }

  ctx.globalCompositeOperation = 'source-over';
  return c;
}
