import type { ReactNode } from 'react';
import s from './StateMessage.module.css';

/** Empty and error states. Copy says what happened and what to do next. */
export function StateMessage({
  kind = 'empty',
  title,
  children,
  actions,
  headingLevel = 2,
}: {
  kind?: 'empty' | 'error';
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  headingLevel?: 2 | 3;
}) {
  const H = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div
      className={`${s.box} ${kind === 'error' ? s.error : ''}`}
      role={kind === 'error' ? 'alert' : undefined}
    >
      <span className={s.tiles} aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <H>{title}</H>
      {children && <p>{children}</p>}
      {actions && <div className={s.actions}>{actions}</div>}
    </div>
  );
}
