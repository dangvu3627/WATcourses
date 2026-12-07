import type { Model } from '../model';
import { ElectiveCard } from './CourseCard';

interface Props {
  model: Model;
  onSelect: (id: string) => void;
}

export function ElectivesView({ model, onSelect }: Props) {
  return (
    <div className="electives">
      {model.electives.map((g) => (
        <section key={g.key} className="egroup" aria-label={g.title}>
          <h3 className="display">{g.title}</h3>
          {g.pools.map((p) => (
            <div key={p.id} className="epool">
              {g.pools.length > 1 && <h4>{p.title}</h4>}
              <p className="rule">
                {p.rule}
                {p.onPath ? ' Shown on your path as dashed slots.' : ''}
                {p.hiddenCount ? ` ${p.hiddenCount} option${p.hiddenCount === 1 ? '' : 's'} closed to your program hidden.` : ''}
              </p>
              {p.ruleOnly ? (
                <p className="rule">Any course that meets the rule counts; the Calendar does not list them.</p>
              ) : (
                <div className="eitems">
                  {p.items.map((i) => (
                    <ElectiveCard
                      key={i.code}
                      code={i.code}
                      after={i.after}
                      role={model.role(i.code)}
                      onPath={model.graph.nodes.has(i.code)}
                      onSelect={onSelect}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
