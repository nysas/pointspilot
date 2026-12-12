/**
 * The pond behind the concierge page (decoration, hidden from assistive tech), with a veil that keeps
 * the chat column readable. On wide screens it has a slow heartbeat ripple near the side column.
 */
import type { MosaicPond } from '../../components/mosaic/engine';
import type { KoiSpec } from '../../components/mosaic/koi';
import { Pond } from '../../components/mosaic/Pond';
import s from '../Concierge.module.css';

const POND_KOI: KoiSpec[] = [
  { id: 'c1', variety: 'hi', length: 130 },
  { id: 'c2', variety: 'kohaku', length: 112 },
  { id: 'c3', variety: 'ogon', length: 96 },
  { id: 'c4', variety: 'showa', length: 84 },
];

export function ConciergePond({ wide, onReady }: { wide: boolean; onReady: (e: MosaicPond | null) => void }) {
  return (
    <div className={s.pond} aria-hidden="true">
      <Pond koi={POND_KOI} heartbeat={wide ? { x: 0.82, y: 0.5, every: 5 } : null} onReady={onReady} />
      <div className={s.veil} />
    </div>
  );
}
