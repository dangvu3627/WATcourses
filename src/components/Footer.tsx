import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { offBoardPools } from '../lib/graph';
import type { Model } from '../model';

/** A footer button that opens a small box above it. Esc or a click outside closes it. */
function FooterPopover({ label, title, align, children }: { label: string; title: string; align: 'left' | 'right'; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const headingId = useId();

  useEffect(() => {
    if (!open) return;
    // Capture phase, so Esc closes this box before the Focus view hears it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      setOpen(false);
    };
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onDown, true);
    };
  }, [open]);

  return (
    <div className="foot-pop" ref={wrap}>
      {open && (
        <div className={`foot-box ${align}`} role="dialog" aria-labelledby={headingId}>
          <h2 id={headingId}>{title}</h2>
          {children}
        </div>
      )}
      <button type="button" className="foot-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label}
      </button>
    </div>
  );
}

/**
 * The strip under the board: degree requirements that have no box on the board (breadth), the
 * "unofficial planner" disclaimer, and the sources the plan was taken from.
 */
export function Footer({ model }: { model: Model }) {
  const pools = offBoardPools(model.plan);
  const courses = pools.reduce((n, p) => n + p.count, 0);
  return (
    <footer className="foot">
      {courses > 0 && (
        <FooterPopover label={`Also required: ${courses} breadth courses`} title="Breadth, any term" align="left">
          <ul>
            {pools.map((p) => (
              <li key={p.id} title={p.rule}>
                {p.count} × {p.title}
              </li>
            ))}
          </ul>
          <p>At least 2 at the 200 level or higher. Communication courses and math cross-listings don't count.</p>
        </FooterPopover>
      )}
      <p className="foot-note">
        Unofficial planner, please contact advisor if in doubts
      </p>
      <FooterPopover label="Sources" title={`Sources (${model.plan.calendarYear})`} align="right">
        <ul>
          {model.plan.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.title}
              </a>
            </li>
          ))}
        </ul>
        <p>{model.hiddenNote}</p>
      </FooterPopover>
    </footer>
  );
}
