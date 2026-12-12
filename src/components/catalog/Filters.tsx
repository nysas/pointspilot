import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import { activeFilterCount, type CatalogFilters } from '../../features/catalog/urlState';
import { arrivalDay, CATEGORY_LABELS, formatPoints } from '../../lib/format';
import { useLatest, useMediaQuery } from '../../lib/hooks';
import { smooth } from '../../lib/smooth';
import { REWARD_CATEGORIES } from '../../lib/schemas';
import { lockScroll, prefersReducedMotion, trapTabWithin, unlockScroll } from '../shell/menu/dom';
import { Button } from '../ui/Button';
import type { RewardCategory, RewardSort } from '../../types';
import s from './Filters.module.css';

const SORTS: { id: RewardSort; label: string }[] = [
  { id: 'featured', label: 'Featured' },
  { id: 'points-asc', label: 'Points: low to high' },
  { id: 'points-desc', label: 'Points: high to low' },
  { id: 'value', label: 'Best value per point' },
  { id: 'name', label: 'Name, A to Z' },
];
/** The slider's top end. At the top, "max" means no upper limit. */
export const RANGE_MAX = 150_000;
const STEP = 500;
/** PageUp and PageDown move a thumb or an exact input by this much. */
const PAGE = 5_000;

const PRESETS: { label: string; name: string; min: number | null; max: number | null }[] = [
  { label: 'Under 10k', name: 'Under 10,000 points', min: null, max: 10_000 },
  { label: '10–25k', name: '10,000 to 25,000 points', min: 10_000, max: 25_000 },
  { label: '25–50k', name: '25,000 to 50,000 points', min: 25_000, max: 50_000 },
  { label: '50k+', name: '50,000 points and up', min: 50_000, max: null },
];
/** Delivery deadlines offered as chips, in IST calendar days from today. */
const DAY_CHOICES = [0, 3, 5, 7];

/**
 * Phones (and short landscape screens): search and categories stay in the bar; the rest live in a
 * sheet behind "Filters". Kept in step with the matching media query in Filters.module.css.
 */
const PHONE = '(max-width: 760px), (max-height: 500px)';
const SHEET_CLOSE_MS = 220;

/** Filters that live in the phone sheet: points range, arrives by and sort. */
const sheetFilterCount = (f: CatalogFilters): number =>
  (f.min !== null || f.max !== null ? 1 : 0) + (f.days !== null ? 1 : 0) + (f.sort !== 'featured' ? 1 : 0);

interface Props {
  filters: CatalogFilters;
  counts?: Record<RewardCategory, number>;
  balance?: number;
  /** How many rewards the current filters find, for the sheet's "Show N rewards". */
  total?: number;
  onChange: (patch: Partial<CatalogFilters>, opts?: { replace?: boolean }) => void;
  onReset: () => void;
}

/** Search, category, points range and sort. Every control writes to the URL (FR-10). */
export function Filters({ filters, counts, balance, total: found, onChange, onReset }: Props) {
  const id = useId();
  const phone = useMediaQuery(PHONE);
  const sheetRef = useRef<HTMLDialogElement>(null);
  const sheetTriggerRef = useRef<HTMLButtonElement>(null);
  const sheet = useFilterSheet(phone, sheetRef, sheetTriggerRef);
  const inSheet = sheetFilterCount(filters);
  const [q, setQ] = useState(filters.q);
  const searchTimer = useRef<number>(undefined);
  const [seenQ, setSeenQ] = useState(filters.q);
  if (seenQ !== filters.q) {
    setSeenQ(filters.q);
    if (filters.q !== q.trim()) setQ(filters.q);
  }

  useEffect(() => {
    if (q.trim() === filters.q) return;
    const id = window.setTimeout(() => onChange({ q }, { replace: true }), 250);
    searchTimer.current = id;
    return () => window.clearTimeout(id);
  }, [q, filters.q, onChange]);

  const total = counts ? Object.values(counts).reduce((n, c) => n + c, 0) : undefined;
  const withinOn = balance !== undefined && filters.max === balance && filters.min === null;

  // "/" jumps to the search box from anywhere on the page, unless the user is already typing.
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, textarea, select, [contenteditable="true"], dialog[open]')) return;
      e.preventDefault();
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A sentinel just above the bar: once it scrolls under the header, the bar is stuck and casts a shadow.
  const sentinel = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !('IntersectionObserver' in window)) return;
    const header =
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 64;
    const io = new IntersectionObserver(
      ([e]) => setStuck(!!e && !e.isIntersecting && e.boundingClientRect.top < header + 1),
      {
        rootMargin: `-${header + 1}px 0px 0px 0px`,
      },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const secondary = (
    <SecondaryFilters filters={filters} balance={balance} withinOn={withinOn} onChange={onChange} />
  );
  const clearAll = activeFilterCount(filters) > 0 && (
    <button
      type="button"
      className={`textlink ${s.clear}`}
      onClick={() => {
        window.clearTimeout(searchTimer.current);
        setQ('');
        onReset();
      }}
    >
      Clear filters
    </button>
  );

  return (
    <>
      <div ref={sentinel} className={s.sentinel} aria-hidden="true" />
      <section role="search" className={`${s.bar} ${stuck ? s.stuck : ''}`} aria-label="Filter rewards">
        <div className={s.inner}>
          <div className={s.search}>
            <label htmlFor={`${id}-q`} className="sr-only">
              Search rewards
            </label>
            <input
              id={`${id}-q`}
              ref={searchRef}
              type="search"
              aria-keyshortcuts="/"
              value={q}
              maxLength={80}
              placeholder={phone ? 'Search rewards' : 'Search headphones, cooking, gift'}
              autoComplete="off"
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  window.clearTimeout(searchTimer.current);
                  if (q.trim() !== filters.q) onChange({ q }, { replace: true });
                }
              }}
            />
            {!q && (
              <kbd className={s.kbd} aria-hidden="true">
                /
              </kbd>
            )}
          </div>

          <div
            className={s.cats}
            role="group"
            aria-label="Category"
            // In the phone scroller, a focused category comes fully into view, clear of the edge fade.
            onFocus={(e) => e.target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })}
          >
            <button
              type="button"
              className={s.cat}
              aria-pressed={!filters.category}
              onClick={() => onChange({ category: null })}
            >
              All {total !== undefined && <span>{total}</span>}
            </button>
            {REWARD_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                className={s.cat}
                aria-pressed={filters.category === c}
                onClick={() => onChange({ category: filters.category === c ? null : c })}
              >
                {CATEGORY_LABELS[c]} {counts && <span>{counts[c]}</span>}
              </button>
            ))}
          </div>

          {phone ? (
            <button
              ref={sheetTriggerRef}
              type="button"
              className={`${s.sheetBtn} ${inSheet ? s.sheetBtnOn : ''}`}
              aria-haspopup="dialog"
              aria-expanded={sheet.open}
              aria-controls={`${id}-sheet`}
              onClick={sheet.show}
            >
              <span className={s.sheetIcon} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              Filters
              {inSheet > 0 && (
                <span className={s.badge}>
                  <span className="sr-only">, </span>
                  {inSheet}
                  <span className="sr-only"> active</span>
                </span>
              )}
            </button>
          ) : (
            <div className={s.row}>
              {secondary}
              {clearAll}
            </div>
          )}
        </div>
      </section>
      {phone && (
        <dialog
          ref={sheetRef}
          id={`${id}-sheet`}
          className={`${s.sheet} ${sheet.closing ? s.sheetClosing : ''}`}
          aria-labelledby={`${id}-sheet-title`}
          data-lenis-prevent
          onKeyDown={(e) => trapTabWithin(sheetRef.current, e.nativeEvent)}
          onCancel={(e) => {
            e.preventDefault();
            sheet.hide();
          }}
          onClose={sheet.onClosed}
        >
          <div className={s.sheetHead}>
            <h2 id={`${id}-sheet-title`}>Filters</h2>
            <button type="button" className={s.sheetClose} data-sheet-close onClick={() => sheet.hide()}>
              Close
            </button>
          </div>
          <div className={s.sheetBody}>{secondary}</div>
          <div className={s.sheetFoot}>
            {inSheet > 0 ? (
              <button
                type="button"
                className={`textlink ${s.clear}`}
                onClick={() => onChange({ min: null, max: null, days: null, sort: 'featured' })}
              >
                Reset these
              </button>
            ) : (
              <span />
            )}
            <Button onClick={() => sheet.hide()}>
              {found === undefined ? 'Show rewards' : `Show ${found} ${found === 1 ? 'reward' : 'rewards'}`}
            </Button>
          </div>
        </dialog>
      )}
    </>
  );
}

/**
 * The phone filter sheet: a native modal dialog (so the page behind is inert and Esc closes it)
 * that slides up, locks the page scroll while open, and closes on a tap on its backdrop. Focus
 * returns to the "Filters" button. On a rotation to a wider screen it closes at once.
 */
function useFilterSheet(
  phone: boolean,
  dialog: RefObject<HTMLDialogElement | null>,
  trigger: RefObject<HTMLButtonElement | null>,
) {
  const [open, setOpen] = useState(false);
  // Rotated to a wider screen: the sheet (and its dialog) is gone, so it is no longer open.
  if (!phone && open) setOpen(false);
  const [closing, setClosing] = useState(false);
  const timer = useRef(0);

  const show = () => {
    const d = dialog.current;
    if (!d || d.open) return;
    window.clearTimeout(timer.current);
    setClosing(false);
    d.showModal();
    // Land on Close, not on the first chip: nothing is changed by arriving.
    d.querySelector<HTMLElement>('[data-sheet-close]')?.focus();
    setOpen(true);
  };
  const hide = (instant = false) => {
    const d = dialog.current;
    if (!d?.open) return;
    if (instant || prefersReducedMotion()) {
      d.close();
      return;
    }
    setClosing(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => d.close(), SHEET_CLOSE_MS);
  };
  const onClosed = () => {
    setOpen(false);
    setClosing(false);
    trigger.current?.focus({ preventScroll: true });
  };
  const hideRef = useLatest(hide);

  // A tap on the backdrop (the dialog box itself, outside its content) closes, as Esc does.
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const onClick = (e: MouseEvent) => {
      if (e.target === d) hideRef.current();
    };
    d.addEventListener('click', onClick);
    return () => d.removeEventListener('click', onClick);
  }, [phone, dialog, hideRef]);

  useEffect(() => {
    if (!open) return;
    lockScroll();
    smooth.stop();
    return () => {
      unlockScroll();
      smooth.start();
    };
  }, [open]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return { open, closing, show, hide, onClosed };
}

/* The filters that sit in the bar on wide screens and in the sheet on phones. */
function SecondaryFilters({
  filters,
  balance,
  withinOn,
  onChange,
}: {
  filters: CatalogFilters;
  balance?: number;
  withinOn: boolean;
  onChange: Props['onChange'];
}) {
  return (
    <>
      <PointsRange min={filters.min} max={filters.max} onChange={(min, max) => onChange({ min, max })} />
      <ArrivesBy days={filters.days} onChange={(days) => onChange({ days })} />
      {balance !== undefined && (
        <button
          type="button"
          className={`${s.toggle} ${withinOn ? s.on : ''}`}
          aria-pressed={withinOn}
          onClick={() => onChange(withinOn ? { min: null, max: null } : { min: null, max: balance })}
        >
          Within my {formatPoints(balance)}
        </button>
      )}
      <label className={s.sort}>
        <span>Sort</span>
        <select value={filters.sort} onChange={(e) => onChange({ sort: e.target.value as RewardSort })}>
          {SORTS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

const clamp = (n: number) => Math.min(RANGE_MAX, Math.max(0, n));

/** "12,500", "12500" or "12.5k" → 12500. Empty means no limit. */
function parsePoints(text: string): number | null | undefined {
  const t = text.trim().toLowerCase().replaceAll(',', '');
  if (!t) return null;
  const m = /^(\d+(?:\.\d+)?)\s*(k)?$/.exec(t);
  if (!m) return undefined;
  return clamp(Math.round(Number(m[1]) * (m[2] ? 1000 : 1)));
}

/**
 * Points: preset chips, two exact inputs and two thumbs over a row of tiles, all showing one range.
 * Thumbs and inputs commit to the URL when let go or confirmed, not on every step.
 */
function PointsRange({
  min,
  max,
  onChange,
}: {
  min: number | null;
  max: number | null;
  onChange: (min: number | null, max: number | null) => void;
}) {
  const id = useId();
  const [a, setA] = useState(min ?? 0);
  const [b, setB] = useState(max ?? RANGE_MAX);
  const [seen, setSeen] = useState({ min, max });
  if (seen.min !== min || seen.max !== max) {
    setSeen({ min, max });
    setA(min ?? 0);
    setB(max ?? RANGE_MAX);
  }
  const range = useRef({ a, b });
  useLayoutEffect(() => {
    range.current = { a, b };
  }, [a, b]);
  const setMin = (value: number) => {
    range.current = { ...range.current, a: value };
    setA(value);
  };
  const setMax = (value: number) => {
    range.current = { ...range.current, b: value };
    setB(value);
  };
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const send = (from: number, to: number) => {
    const l = Math.min(from, to);
    const h = Math.max(from, to);
    setMin(l);
    setMax(h);
    const nMin = l <= 0 ? null : l;
    const nMax = h >= RANGE_MAX ? null : h;
    if (nMin !== min || nMax !== max) onChange(nMin, nMax);
  };
  const commit = (e: SyntheticEvent<HTMLInputElement>, minimum: boolean) => {
    const value = Number(e.currentTarget.value);
    if (minimum) send(value, range.current.b);
    else send(range.current.a, value);
  };
  const pa = lo / RANGE_MAX;
  const pb = hi / RANGE_MAX;
  const keyCommit = (e: KeyboardEvent<HTMLInputElement>, minimum: boolean) => {
    if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || e.key.startsWith('Page'))
      commit(e, minimum);
  };
  // Browsers page a range input by a tenth of its span; 5,000 points is a more useful jump.
  const page = (e: KeyboardEvent, minimum: boolean) => {
    if (e.key !== 'PageUp' && e.key !== 'PageDown') return;
    e.preventDefault();
    const value = minimum ? range.current.a : range.current.b;
    (minimum ? setMin : setMax)(clamp(value + (e.key === 'PageUp' ? PAGE : -PAGE)));
  };
  const active = PRESETS.find((p) => p.min === min && p.max === max);

  return (
    <div className={s.points} style={{ '--a': pa, '--b': pb } as CSSProperties}>
      <div className={s.pointsHead}>
        <span className={s.kicker} aria-hidden="true">
          Points
        </span>
        <div className={s.chips} role="group" aria-label="Points range">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className={s.chip}
              aria-pressed={p === active}
              title={p.name}
              onClick={() => (p === active ? onChange(null, null) : onChange(p.min, p.max))}
            >
              {p.label}
              {/* The accessible name keeps the visible text first (WCAG 2.5.3) and adds the unit. */}
              <span className="sr-only"> points</span>
            </button>
          ))}
        </div>
      </div>
      <div className={s.range}>
        <div className={s.exact}>
          <ExactInput
            id={`${id}-min`}
            label="From"
            name="Minimum points, exact"
            value={lo}
            empty={lo <= 0}
            onCommit={(n) => send(n ?? 0, range.current.b)}
          />
          <span aria-hidden="true">–</span>
          <ExactInput
            id={`${id}-max`}
            label="To"
            name="Maximum points, exact"
            value={hi}
            empty={hi >= RANGE_MAX}
            onCommit={(n) => send(range.current.a, n ?? RANGE_MAX)}
          />
        </div>
        <div className={s.track}>
          <span className={s.tiles} aria-hidden="true">
            {Array.from({ length: 24 }, (_, i) => (
              <i key={i} className={i / 24 >= pa - 0.001 && i / 24 < pb ? s.on : ''} />
            ))}
          </span>
          <input
            type="range"
            min={0}
            max={RANGE_MAX}
            step={STEP}
            value={a}
            aria-label="Minimum points"
            aria-valuetext={`${formatPoints(a)} points`}
            onChange={(e) => setMin(Number(e.target.value))}
            onKeyDown={(e) => page(e, true)}
            onPointerUp={(e) => commit(e, true)}
            onKeyUp={(e) => keyCommit(e, true)}
            onBlur={(e) => commit(e, true)}
          />
          <input
            type="range"
            min={0}
            max={RANGE_MAX}
            step={STEP}
            value={b}
            aria-label="Maximum points"
            aria-valuetext={b >= RANGE_MAX ? 'No upper limit' : `${formatPoints(b)} points`}
            onChange={(e) => setMax(Number(e.target.value))}
            onKeyDown={(e) => page(e, false)}
            onPointerUp={(e) => commit(e, false)}
            onKeyUp={(e) => keyCommit(e, false)}
            onBlur={(e) => commit(e, false)}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * A small exact-number box that follows the slider. Typing keeps a draft; Enter or leaving the box
 * commits it. Arrow keys step by 500, PageUp and PageDown by 5,000.
 */
function ExactInput({
  id,
  label,
  name,
  value,
  empty,
  onCommit,
}: {
  id: string;
  label: string;
  name: string;
  value: number;
  empty: boolean;
  onCommit: (n: number | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (empty ? '' : formatPoints(value));
  const finish = () => {
    if (draft === null) return;
    const n = parsePoints(draft);
    setDraft(null);
    if (n !== undefined) onCommit(n);
  };
  return (
    <label className={s.exactField} htmlFor={id}>
      <span aria-hidden="true">{label}</span>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={name}
        aria-invalid={draft !== null && parsePoints(draft) === undefined}
        placeholder="Any"
        value={shown}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={finish}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            finish();
            return;
          }
          const step = { ArrowUp: STEP, ArrowDown: -STEP, PageUp: PAGE, PageDown: -PAGE }[e.key];
          if (step === undefined) return;
          e.preventDefault();
          const base = parsePoints(draft ?? String(value)) ?? value;
          const next = clamp((base ?? 0) + step);
          setDraft(null);
          onCommit(next);
        }}
      />
    </label>
  );
}

/** Delivery deadline chips: today (instant only) or a date a few days out, in IST. */
function ArrivesBy({ days, onChange }: { days: number | null; onChange: (days: number | null) => void }) {
  const now = new Date();
  const choices =
    days !== null && !DAY_CHOICES.includes(days) ? [...DAY_CHOICES, days].sort((x, y) => x - y) : DAY_CHOICES;
  return (
    <div className={s.arrives}>
      <span className={s.kicker} aria-hidden="true">
        Arrives by
      </span>
      <div className={s.chips} role="group" aria-label="Arrives by">
        <button type="button" className={s.chip} aria-pressed={days === null} onClick={() => onChange(null)}>
          Any time
        </button>
        {choices.map((n) => {
          const date = arrivalDay(n, now);
          return (
            <button
              key={n}
              type="button"
              className={`${s.chip} ${s.dateChip}`}
              aria-pressed={days === n}
              title={n === 0 ? 'Today, instant rewards only' : `By ${date}, within ${n} days`}
              onClick={() => onChange(days === n ? null : n)}
            >
              {/* Visible text stays in the accessible name (WCAG 2.5.3); the hidden part adds context. */}
              <b>{n === 0 ? 'Today' : date.split(',')[0]}</b>
              <small>{n === 0 ? 'Instant' : date.split(', ')[1]}</small>
              <span className="sr-only">{n === 0 ? ', instant rewards only' : `, within ${n} days`}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
