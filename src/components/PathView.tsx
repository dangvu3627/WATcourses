import { TERMS, type Term } from '../lib/types';
import type { Model } from '../model';
import { PathCard } from './CourseCard';

const SEASON: Record<Term, string> = {
  '1A': 'Year 1 · Fall',
  '1B': 'Year 1 · Winter',
  '2A': 'Year 2',
  '2B': 'Year 2',
  '3A': 'Year 3',
  '3B': 'Year 3',
  '4A': 'Year 4',
  '4B': 'Year 4',
};

interface Props {
  model: Model;
  current: Term;
  onSelect: (id: string) => void;
  onChoose: (key: string, code: string) => void;
}

export function PathView({ model, current, onSelect, onChoose }: Props) {
  const next = TERMS[TERMS.indexOf(current) + 1];
  return (
    <div>
      {TERMS.map((t) => {
        const nodes = model.byTerm[t];
        const sub = t === current ? 'You are here' : TERMS.indexOf(t) < TERMS.indexOf(current) ? 'Done' : SEASON[t];
        return (
          <section key={t} className={`term-row${t === current ? ' current' : ''}`} aria-label={`Term ${t}`}>
            <div className="term-label">
              <strong className="display">{t}</strong>
              <span>{sub}</span>
            </div>
            <div className="cards">
              {nodes.length === 0 && <span className="empty-term">Nothing required this term.</span>}
              {nodes.map((n) => (
                <PathCard
                  key={n.id}
                  node={n}
                  role={model.role(n.id)}
                  status={model.status(n.id)}
                  nextTerm={next ? `in ${next}` : undefined}
                  onSelect={onSelect}
                  onChoose={onChoose}
                  onPath={(c) => model.graph.nodes.has(c)}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
