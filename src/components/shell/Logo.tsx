/** Hand-laid koi, nine tiles long. Same bitmap as the favicon. */
const BITMAP = ['..ooo....t', '.owwoorr.t', 'oewwwoorrt', '.owwwwoo.t', '..ooo....'];
const FILL: Record<string, string> = { o: '#ec7c3c', w: '#f5f1e6', r: '#d14a3a', e: '#26343c', t: '#e06c2e' };

export function LogoMark({ size = 30 }: { size?: number }) {
  const cells: { x: number; y: number; c: string }[] = [];
  BITMAP.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const c = FILL[ch];
      if (c) cells.push({ x, y, c });
    }),
  );
  return (
    <svg
      className="logo-mark"
      width={size}
      height={(size / 10) * 5}
      viewBox="0 0 10 5"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {cells.map((t) => (
        <rect key={`${t.x}.${t.y}`} x={t.x + 0.06} y={t.y + 0.06} width=".88" height=".88" fill={t.c} />
      ))}
    </svg>
  );
}
