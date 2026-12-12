/**
 * The seam's grip (FR-01): a wide, invisible hit strip with a "Before | After" handle in the middle.
 * It is a real slider for assistive tech and the keyboard; `useSeam` supplies its value and handlers.
 */
import type { KeyboardEvent, PointerEvent } from 'react';
import s from './Seam.module.css';

interface Props {
  /** Percent of the hero given to the statement. */
  value: number;
  /** The seam runs across the hero (portrait phones): Before sits above After. */
  vertical: boolean;
  onPointerDown: (e: PointerEvent<HTMLDivElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
  onDoubleClick: () => void;
}

export function Seam({ value, vertical, onPointerDown, onKeyDown, onDoubleClick }: Props) {
  return (
    <div
      className={s.seam}
      role="slider"
      tabIndex={0}
      aria-label="Statement and pond divider"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      aria-valuetext={`${value}% statement, ${100 - value}% pond`}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={onDoubleClick}
      data-no-pond
    >
      <span className={s.grip}>
        <span>Before</span>
        <span>After</span>
      </span>
    </div>
  );
}
