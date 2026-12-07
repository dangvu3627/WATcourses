// Static data built by `npm run data:build` and the hand-written plan files.
import catalogJson from '../data/build/catalog.json';
import indexJson from '../data/plans/index.json';
import type { Catalog, Plan, PlanIndexEntry } from './lib/types';

export const catalog = catalogJson as unknown as Catalog;
export const planIndex = indexJson as PlanIndexEntry[];

const planModules = import.meta.glob<Plan>('../data/plans/*--*.json', { eager: true, import: 'default' });
export const plans: Record<string, Plan> = Object.fromEntries(Object.values(planModules).map((p) => [p.id, p]));

export const programs = [...new Map(planIndex.map((p) => [p.program, p.programTitle])).entries()].map(([key, title]) => ({
  key,
  title,
}));

export function specializationsFor(program: string) {
  return planIndex.filter((p) => p.program === program).map((p) => ({ key: p.specialization, title: p.specializationTitle }));
}
