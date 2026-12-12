import { Link } from 'react-router-dom';
import { PixelType } from '../mosaic/PixelType';
import { NAV_LINKS } from './nav';
import s from './Footer.module.css';

export function Footer() {
  return (
    <footer className={s.footer}>
      <div className={s.word}>
        <PixelType text="POINTSPILOT" ink="orange" repel label="PointsPilot" />
      </div>
      <div className={s.row}>
        <nav aria-label="Footer">
          {NAV_LINKS.map((l) => (
            <Link key={l.to} to={l.to}>
              {l.label}
            </Link>
          ))}
          <Link to="/observability">LLM call log</Link>
        </nav>
        <p>
          A rewards concierge for one seeded cardholder. Mock data only: no real points, cards or payments.
        </p>
        <p className={s.fine}>
          Points use Indian digit grouping. The concierge can propose a redemption; only you can confirm one.
        </p>
      </div>
    </footer>
  );
}
