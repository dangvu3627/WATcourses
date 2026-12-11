import { useEffect, useId, useRef, useState } from "react";

type Props = {
  /** Title of the chosen specialization, or null when none: adds its violet key. */
  specTitle: string | null;
};

/**
 * A round "?" in the bottom-left corner. It opens a short help box with the colour key and how to
 * use the board, so the board itself carries no legend strip.
 */
export function HelpButton({ specTitle }: Props) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const headingId = useId();

  useEffect(() => {
    if (!open) return;
    // Capture phase, so Esc closes the help box before the Focus view hears it.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setOpen(false);
    };
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [open]);

  return (
    <div className="help" ref={wrap}>
      {open && (
        <div className="help-box" role="dialog" aria-labelledby={headingId}>
          <h2 id={headingId}>How to read the board?</h2>
          <ul className="help-key">
            <li><i className="swatch anc" />Take first</li>
            <li><i className="swatch desc" />Leads to</li>
            {specTitle && <li><i className="swatch spec" />{specTitle}</li>}
            <li><i className="swatch coreq" />Corequisite</li>
            <li><i className="swatch warn" />Warning</li>
            <li><i className="key-tag also">×2</i>Fits 2 categories</li>
            <li><i className="key-tag">0.25</i>Units, if not 0.5</li>
            <li className="wide"><i className="key-tag">Min. 60%</i>Prereq grade needed</li>
            <li className="wide"><i className="key-red">2.5</i>Red header: term over 2.5 units</li>
          </ul>
        </div>
      )}
      <button
        type="button"
        className="help-btn"
        aria-label="Help"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        ?
      </button>
    </div>
  );
}
