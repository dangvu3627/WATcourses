// View state lives in React state and the URL query string, so a link reproduces the view.
// Nothing is saved anywhere else.
import { useCallback, useEffect, useState } from 'react';
import { TERMS, type Term } from './lib/types';
import type { Choices } from './lib/graph';
import { planIndex } from './data';

export interface AppState {
  program: string;
  specialization: string;
  term: Term;
  /** Selected course code or slot id. */
  sel: string | null;
  choices: Choices;
  /** Terms the student dragged courses to, by node id. */
  moves: Record<string, Term>;
}

export const DEFAULT_STATE: AppState = {
  program: 'bcs',
  specialization: 'digital-hardware',
  term: '1A',
  sel: null,
  choices: {},
  moves: {},
};

// Choices are written as "key>code" pairs separated by "~", e.g. pick=CS 136|CS 146>CS 146
function encodeChoices(c: Record<string, string>): string {
  return Object.entries(c)
    .map(([k, v]) => `${k}>${v}`)
    .join('~');
}

function decodeChoices(s: string | null): Choices {
  if (!s) return {};
  const out: Choices = {};
  for (const pair of s.split('~')) {
    const [k, v] = pair.split('>');
    if (k && v) out[k] = v;
  }
  return out;
}

export function parseState(search: string): AppState {
  const q = new URLSearchParams(search);
  const program = q.get('program') ?? DEFAULT_STATE.program;
  const validProgram = planIndex.some((p) => p.program === program) ? program : DEFAULT_STATE.program;
  const spec = q.get('spec') ?? (q.has('program') ? 'none' : DEFAULT_STATE.specialization);
  const validSpec = planIndex.some((p) => p.program === validProgram && p.specialization === spec) ? spec : 'none';
  const term = (q.get('term') ?? '').toUpperCase() as Term;
  const moves = Object.fromEntries(
    Object.entries(decodeChoices(q.get('move'))).filter(([, t]) => TERMS.includes(t as Term)),
  ) as Record<string, Term>;
  return {
    program: validProgram,
    specialization: validSpec,
    term: TERMS.includes(term) ? term : DEFAULT_STATE.term,
    sel: q.get('sel'),
    choices: decodeChoices(q.get('pick')),
    moves,
  };
}

export function toSearch(s: AppState): string {
  const q = new URLSearchParams();
  q.set('program', s.program);
  q.set('spec', s.specialization);
  q.set('term', s.term);
  if (s.sel) q.set('sel', s.sel);
  const picks = encodeChoices(s.choices);
  if (picks) q.set('pick', picks);
  const moves = encodeChoices(s.moves);
  if (moves) q.set('move', moves);
  // TEMPORARY: keep the Focus view trial switch (?focus=route|reorder) when the state changes.
  const focus = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('focus');
  if (focus) q.set('focus', focus);
  return '?' + q.toString();
}

export function useUrlState(): [AppState, (patch: Partial<AppState>) => void] {
  const [state, setState] = useState<AppState>(() => parseState(window.location.search));

  useEffect(() => {
    const url = toSearch(state);
    if (url !== window.location.search) window.history.replaceState(null, '', url);
  }, [state]);

  useEffect(() => {
    const onPop = () => setState(parseState(window.location.search));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const update = useCallback((patch: Partial<AppState>) => setState((s) => ({ ...s, ...patch })), []);
  return [state, update];
}
