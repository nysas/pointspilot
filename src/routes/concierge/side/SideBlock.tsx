/** One titled panel in the concierge's side column: a section labelled by its small-caps heading. */
import type { ReactNode } from 'react';
import s from '../Side.module.css';

interface Props {
  /** Used for the heading's id, `side-<id>`. */
  id: string;
  title: string;
  className?: string;
  children: ReactNode;
}

export function SideBlock({ id, title, className, children }: Props) {
  return (
    <section className={className ? `${s.block} ${className}` : s.block} aria-labelledby={`side-${id}`}>
      <h2 id={`side-${id}`} className={s.k}>
        {title}
      </h2>
      {children}
    </section>
  );
}
