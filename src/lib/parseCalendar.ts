// Parser for the Undergraduate Calendar's requisite markup (Kuali Catalog "rule view" HTML).
// The Calendar publishes each course's prerequisites, corequisites and antirequisites as nested
// lists: group headers ("Complete 1 of the following") around leaf rules ("Earned a minimum grade
// of 60% in each of the following: CS135"). This turns that markup into the same ReqNode tree the
// Open Data API text parser produces. Build-time only (uses node-html-parser).

import { parse, HTMLElement, NodeType } from 'node-html-parser';
import type { ReqNode } from './types';
import { normalizeCode } from './codes';
import { simplify, restrictionGroupsFromText } from './reqTree';

export type CalendarField = 'prerequisites' | 'corequisites' | 'antirequisites';

export interface CalendarRules {
  prerequisites?: string;
  corequisites?: string;
  antirequisites?: string;
}

/** Parse the three requisite fields of one Calendar course into one tree. */
export function parseCalendarRules(rules: CalendarRules): ReqNode | null {
  const items: ReqNode[] = [];
  if (rules.prerequisites) items.push(...topItems(parseField(rules.prerequisites, 'prerequisites')));
  if (rules.corequisites) {
    const co = parseField(rules.corequisites, 'corequisites');
    for (const node of topItems(co)) {
      if (node.kind === 'coreq' || node.kind === 'restriction' || node.kind === 'raw' || node.kind === 'level') items.push(node);
      else items.push({ kind: 'coreq', req: node });
    }
  }
  if (rules.antirequisites) items.push(...topItems(parseField(rules.antirequisites, 'antirequisites')));
  if (items.length === 0) return null;
  return simplify({ kind: 'all', items });
}

function topItems(node: ReqNode | null): ReqNode[] {
  if (!node) return [];
  return node.kind === 'all' ? node.items : [node];
}

/** Parse one field's HTML. */
export function parseField(html: string, field: CalendarField): ReqNode | null {
  const root = parse(html);
  const ul = firstDescendant(root, 'ul');
  if (!ul) {
    const text = root.text.trim();
    return text ? { kind: 'raw', text } : null;
  }
  const items = parseList(ul, field);
  return items.length === 0 ? null : simplify({ kind: 'all', items });
}

function elementChildren(el: HTMLElement): HTMLElement[] {
  return el.childNodes.filter((n): n is HTMLElement => n.nodeType === NodeType.ELEMENT_NODE);
}

function firstDescendant(el: HTMLElement, tag: string): HTMLElement | null {
  for (const child of elementChildren(el)) {
    if (child.tagName?.toLowerCase() === tag) return child;
    const found = firstDescendant(child, tag);
    if (found) return found;
  }
  return null;
}

/** Items of a <ul>: its <li> children, including those wrapped in group-header <div>s. */
function parseList(ul: HTMLElement, field: CalendarField): ReqNode[] {
  const out: ReqNode[] = [];
  for (const child of elementChildren(ul)) {
    const tag = child.tagName.toLowerCase();
    if (tag === 'li') out.push(parseItem(child, field));
    else if (tag === 'div') {
      for (const li of elementChildren(child)) if (li.tagName.toLowerCase() === 'li') out.push(parseItem(li, field));
    }
  }
  return out;
}

function parseItem(li: HTMLElement, field: CalendarField): ReqNode {
  const test = li.getAttribute('data-test');
  if (test && test.startsWith('ruleView')) return parseLeaf(li, field);
  const header = elementChildren(li).find((c) => c.tagName.toLowerCase() === 'span');
  const sub = elementChildren(li).find((c) => c.tagName.toLowerCase() === 'ul');
  const headerText = clean(header?.text ?? '');
  if (!sub) return { kind: 'raw', text: headerText || clean(li.text) };
  const items = parseList(sub, field);
  if (/^complete all of the following/i.test(headerText)) return { kind: 'all', items };
  // Conditional groups: "The following prerequisites are applicable to students enrolled in a
  // Faculty of Mathematics program". Keep them when the condition covers Math/CS students;
  // otherwise record the condition as text, since it does not apply to this app's students.
  const cond = /(?:applicable to|only for|is for)\s+(?:students\s+)?(?:enrolled\s+in\s+|in\s+(?:the\s+)?)?(.*?)(?:\s+only)?[:.]?$/i.exec(headerText);
  if (cond) {
    return /math|computer science/i.test(cond[1]) ? { kind: 'all', items } : { kind: 'external', text: headerText };
  }
  const n = /^complete (\d+) of the following/i.exec(headerText);
  if (n) return { kind: 'oneOf', items, count: Number(n[1]) };
  return { kind: 'raw', text: headerText };
}

function clean(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/** Text of a leaf before its course list, plus the courses and programs it links to. */
function leafParts(li: HTMLElement): { lead: string; full: string; courses: string[]; programs: string[] } {
  const result = li.querySelector('[data-test$="-result"]') ?? li;
  const courses: string[] = [];
  const programs: string[] = [];
  for (const a of result.querySelectorAll('a')) {
    const href = a.getAttribute('href') ?? '';
    const text = clean(a.text);
    if (href.includes('/courses/')) {
      const code = normalizeCode(text);
      if (code) courses.push(code);
    } else if (href.includes('/programs/')) programs.push(text.replace(/&amp;/g, '&'));
  }
  const listDiv = elementChildren(result).find((c) => c.tagName.toLowerCase() === 'div' && c.querySelector('ul'));
  const full = clean(result.text).replace(/&amp;/g, '&');
  let lead = full;
  if (listDiv) {
    const listText = clean(listDiv.text);
    const i = full.lastIndexOf(listText);
    if (i >= 0) lead = full.slice(0, i).trim();
  }
  return { lead, full, courses, programs };
}

/** Course codes written as plain text, e.g. "Not completed any of the following: PHYS239". */
function codesInText(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\b([A-Z]{2,8})\s?(\d{3}[A-Z]{0,2})\b/g)) {
    const code = normalizeCode(m[0]);
    if (code) out.push(code);
  }
  return out;
}

function courses(codes: string[], minGrade?: number): ReqNode[] {
  return codes.map((code) => (minGrade ? { kind: 'course', code, minGrade } : { kind: 'course', code }));
}

function parseLeaf(li: HTMLElement, field: CalendarField): ReqNode {
  const { lead, full, courses: linked, programs } = leafParts(li);
  const afterColon = full.includes(':') ? full.slice(full.indexOf(':') + 1).trim() : '';
  const codes = linked.length ? linked : codesInText(afterColon);
  let m: RegExpExecArray | null;

  // Antirequisites
  if (/^not completed (nor concurrently enrolled in )?any of the following/i.test(lead)) {
    return { kind: 'antireq', courses: codes, text: full };
  }
  if (field === 'antirequisites' && /^not completed/i.test(lead)) {
    return { kind: 'antireq', courses: codes, text: full };
  }

  // Corequisites
  if ((m = /^completed or concurrently enrolled in(?: at least (\d+) of the following)?/i.exec(lead))) {
    if (codes.length === 0) return { kind: 'raw', text: full };
    const n = m[1] ? Number(m[1]) : undefined;
    const req: ReqNode = n ? { kind: 'oneOf', items: courses(codes), count: n } : { kind: 'all', items: courses(codes) };
    return { kind: 'coreq', req: simplify(req) };
  }

  // Completed courses
  if (/^must have completed the following/i.test(lead)) {
    if (codes.length) return { kind: 'all', items: courses(codes) };
    if (afterColon) return { kind: 'external', text: afterColon };
  }
  if (/^must have completed:/i.test(full) && codes.length === 0 && afterColon) return { kind: 'external', text: afterColon };
  if ((m = /^must have completed (?:at least )?(\d+) of the following/i.exec(lead))) {
    const n = Number(m[1]);
    if (codes.length) return { kind: 'oneOf', items: courses(codes), count: n };
    if (afterColon) {
      const parts = afterColon.split(/,\s*|\s+or\s+/).filter(Boolean);
      return simplify({ kind: 'oneOf', items: parts.map((t) => ({ kind: 'external', text: t })), count: n });
    }
  }
  if ((m = /^earned a minimum grade of (\d+)% in (?:each of the following|the following)/i.exec(lead)) && codes.length) {
    return { kind: 'all', items: courses(codes, Number(m[1])) };
  }
  if ((m = /^earned a minimum grade of (\d+)% in at least (\d+) of the following/i.exec(lead)) && codes.length) {
    return { kind: 'oneOf', items: courses(codes, Number(m[1])), count: Number(m[2]) };
  }

  // Level
  if ((m = /^students must be in level (\d[AB])( or higher)?/i.exec(full))) {
    const level = m[1].toUpperCase();
    return { kind: 'level', level, text: m[2] ? `Level at least ${level}` : `Level ${level}` };
  }

  // Requirements that are not specific courses
  if (/^earned at least [\d.]+ units? from\b/i.test(full)) return { kind: 'external', text: full };
  if (/^obtained all of the following milestones/i.test(full)) return { kind: 'external', text: full };
  // Scope notes that qualify their sibling rules, e.g. "The following prerequisites are applicable
  // to students enrolled in a Faculty of Mathematics program".
  if (codes.length === 0 && /\b(applicable to|only for|is for)\b.*\bstudents?\b|\bstudents only\b/i.test(full)) {
    return { kind: 'external', text: full };
  }
  if (/^corequisite \(see below\)$/i.test(full)) return { kind: 'external', text: 'Corequisite (see corequisites)' };
  if (/^(4U|OAC|grade 12)\b/i.test(full) && codes.length === 0) {
    return simplify({ kind: 'oneOf', items: full.split(/\s+or\s+|,\s*/).map((t) => ({ kind: 'external', text: t })) });
  }

  // Program restrictions
  if (/^enrolled in\b/i.test(full)) {
    if (programs.length) return { kind: 'restriction', mode: 'only', groups: programs, text: full };
    return { kind: 'restriction', mode: 'only', groups: restrictionGroupsFromText(full.replace(/^enrolled in\s*/i, '')), text: full };
  }
  if (/^not (?:open to|enrolled in)\b/i.test(full)) {
    if (programs.length) return { kind: 'restriction', mode: 'not', groups: programs, text: full };
    return {
      kind: 'restriction',
      mode: 'not',
      groups: restrictionGroupsFromText(full.replace(/^not (?:open to|enrolled in)\s*/i, '')),
      text: full,
    };
  }
  if (/^(?:open only to|restricted to|only open to)\b/i.test(full)) {
    return {
      kind: 'restriction',
      mode: 'only',
      groups: programs.length ? programs : restrictionGroupsFromText(full.replace(/^(?:open only to|restricted to|only open to)\s*/i, '')),
      text: full,
    };
  }
  if (/\baverage\b/i.test(full) && codes.length === 0) return { kind: 'external', text: full };

  return { kind: 'raw', text: full };
}
