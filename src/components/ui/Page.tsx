import type { ReactNode } from 'react';
import s from './Page.module.css';

export const wrapClass = s.wrap;

export function PageHeader({ title, lead, aside }: { title: string; lead?: ReactNode; aside?: ReactNode }) {
  return (
    <header className={s.head}>
      <h1 className={s.title}>{title}</h1>
      {lead && <p className={s.lead}>{lead}</p>}
      {aside && <div className={s.aside}>{aside}</div>}
    </header>
  );
}
