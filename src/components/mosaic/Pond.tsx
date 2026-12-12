import { useEffect, useRef, useState, type RefObject } from 'react';
import { MosaicPond, type MosaicOptions } from './engine';
import type { Koi, KoiSpec } from './koi';
import { useTheme } from '../../features/theme/theme';
import { useLatest, useReducedMotion } from '../../lib/hooks';
import s from './Pond.module.css';

export interface KoiLabel {
  title: string;
  meta: string;
}

interface Props {
  koi: KoiSpec[];
  labels?: Record<string, KoiLabel>;
  onCatch?: (id: string) => void;
  onFeed?: () => void;
  eventTarget?: RefObject<HTMLElement | null>;
  heartbeat?: MosaicOptions['heartbeat'];
  split?: number;
  tile?: number;
  className?: string;
  onReady?: (engine: MosaicPond | null) => void;
  listLabel?: string;
  /**
   * Where the keyboard list of koi goes. `inline` (the default) renders it inside the pond;
   * `external` leaves it to the caller, who renders `<KoiList>` later in the DOM, for example after
   * the page's main actions so they come first in tab order.
   */
  listPlacement?: 'inline' | 'external';
}

/** The pond for keyboard and screen-reader users: one button per koi that highlights it on focus and catches it. */
export function KoiList({
  koi,
  labels,
  label,
  engine,
}: {
  koi: KoiSpec[];
  labels: Record<string, KoiLabel>;
  label: string;
  engine: RefObject<MosaicPond | null>;
}) {
  if (Object.keys(labels).length === 0) return null;
  return (
    <ul className="sr-only" aria-label={label}>
      {koi.map((k) => (
        <li key={k.id}>
          <button
            type="button"
            onFocus={() => engine.current?.focusKoi(k.id)}
            onBlur={() => engine.current?.focusKoi(null)}
            onClick={() => engine.current?.catchKoi(k.id)}
          >
            Catch {labels[k.id]?.title}, {labels[k.id]?.meta}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Pond({
  koi,
  labels = {},
  onCatch,
  onFeed,
  eventTarget,
  heartbeat = null,
  split = 0,
  tile,
  className = '',
  onReady,
  listLabel = 'Rewards in the pond',
  listPlacement = 'inline',
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const tagRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<MosaicPond | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const { resolved } = useTheme();
  const reduced = useReducedMotion();
  const cbs = useLatest({ onCatch, onFeed, onReady });

  useEffect(() => {
    const canvas = canvasRef.current!;
    const latest = cbs;
    const engine = new MosaicPond(
      canvas,
      { koi, tile, night: resolved === 'dark', split, heartbeat, calm: reduced },
      {
        onHover: (k: Koi | null) => setHovered(k?.id ?? null),
        onCatch: (k: Koi) => cbs.current.onCatch?.(k.id),
        onFeed: () => cbs.current.onFeed?.(),
        onFrame: (h) => {
          const tag = tagRef.current;
          if (tag && h)
            tag.style.transform = `translate3d(${Math.round(h.x)}px, ${Math.round(h.y - h.length * 0.35)}px, 0)`;
        },
      },
    );
    engineRef.current = engine;
    cbs.current.onReady?.(engine);

    const ro = new ResizeObserver(() => engine.resize());
    ro.observe(canvas);
    let visible = true;
    const sync = () => (visible && !document.hidden ? engine.start() : engine.stop());
    const io = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
      sync();
    });
    io.observe(canvas);
    document.addEventListener('visibilitychange', sync);

    const target = eventTarget?.current ?? wrapRef.current!;
    const isUi = (el: EventTarget | null) =>
      el instanceof Element && !!el.closest('a,button,input,textarea,select,[data-no-pond]');
    const local = (e: { clientX: number; clientY: number }) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const move = (e: PointerEvent) => {
      const p = local(e);
      engine.pointerMove(p.x, p.y, e.timeStamp);
      target.style.cursor = !isUi(e.target) && engine.hovered ? 'pointer' : '';
    };
    const leave = () => engine.pointerLeave();
    const click = (e: MouseEvent) => {
      if (isUi(e.target)) return;
      const p = local(e);
      engine.click(p.x, p.y);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerleave', leave);
    target.addEventListener('click', click);
    return () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerleave', leave);
      target.removeEventListener('click', click);
      document.removeEventListener('visibilitychange', sync);
      io.disconnect();
      ro.disconnect();
      engine.stop();
      engineRef.current = null;
      latest.current.onReady?.(null);
    };
    // Created once; live props are pushed below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => engineRef.current?.setKoi(koi), [koi]);
  useEffect(
    () => engineRef.current?.set({ night: resolved === 'dark', calm: reduced, heartbeat }),
    [resolved, reduced, heartbeat],
  );

  const label = hovered ? labels[hovered] : undefined;
  return (
    <div ref={wrapRef} className={`${s.pond} ${className}`}>
      <canvas ref={canvasRef} className={s.canvas} aria-hidden="true" />
      <div ref={tagRef} className={`${s.tag} ${label ? s.on : ''}`} aria-hidden="true">
        {label && (
          <>
            <b>{label.title}</b>
            <span>{label.meta}</span>
          </>
        )}
      </div>
      {listPlacement === 'inline' && (
        <KoiList koi={koi} labels={labels} label={listLabel} engine={engineRef} />
      )}
    </div>
  );
}
