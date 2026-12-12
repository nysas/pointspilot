/**
 * Home hero (FR-01: the balance up front, the expiring nudge, a way into the concierge). A printed
 * statement sits left of a draggable seam and the living pond sits right of it; each koi is a real
 * in-stock reward you can catch. On scroll the pond melts into the next section.
 *
 * Tab order: the copy's links and buttons, then the seam, then the pond's "Catch …" list, so the
 * main actions come before the nine decorative koi.
 */
import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MosaicPond } from '../../../components/mosaic/engine';
import { KoiList, Pond } from '../../../components/mosaic/Pond';
import { useMediaQuery, useReducedMotion } from '../../../lib/hooks';
import s from './Hero.module.css';
import { HeroLayer } from './HeroLayer';
import { Seam } from './Seam';
import { useHeroData } from './useHeroData';
import { useMelt } from './useMelt';
import { NARROW, useSeam } from './useSeam';

const POND_LIST_LABEL = 'Rewards swimming in the pond';

export function Hero() {
  const { facts, koi, labels } = useHeroData();
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  // On portrait phones the seam runs across the hero, so it never cuts through the headline's words.
  const vertical = useMediaQuery(NARROW);
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const engine = useRef<MosaicPond | null>(null);
  const seam = useSeam(stage, engine, reduced, vertical);
  const melt = useMelt(section, stage, engine, reduced);

  return (
    <section
      ref={section}
      className={`${s.hero} ${reduced ? s.still : ''}`}
      aria-labelledby="hero-title"
      aria-describedby="hero-how"
    >
      <div ref={stage} className={s.stage} data-axis={vertical ? 'y' : 'x'}>
        {koi.length > 0 && (
          <Pond
            koi={koi}
            labels={labels}
            eventTarget={stage}
            split={1}
            className={s.pond}
            onReady={(e) => {
              engine.current = e;
              e?.set({ split: seam.split.current, melt: melt.current, axis: vertical ? 'y' : 'x' });
              stage.current?.toggleAttribute('data-pond', !!e);
            }}
            onCatch={(id) => window.setTimeout(() => void navigate(`/rewards/${id}`), 380)}
            listPlacement="external"
          />
        )}

        <HeroLayer variant="after" f={facts} across={vertical} />
        <HeroLayer variant="before" f={facts} across={vertical} />

        <Seam
          value={seam.aria}
          vertical={vertical}
          onPointerDown={seam.onPointerDown}
          onKeyDown={seam.onKeyDown}
          onDoubleClick={seam.onDoubleClick}
        />

        {koi.length > 0 && <KoiList koi={koi} labels={labels} label={POND_LIST_LABEL} engine={engine} />}
      </div>
    </section>
  );
}
