// Parser for the UW Open Data API's free-text `requirementsDescription`, e.g.
//   "Prereq: CS 240/240E, 241/241E, 246/246E, (CS 251/251E or ECE 222); Honours Computer Science,
//    Honours Data Science (BCS), BCFM, BSE students only. Antireq: ECE 254, 350, MTE 241, SE 350"
// Output is a ReqNode tree. Anything the parser can't read becomes a `raw` node holding the text.

import type { ReqNode } from './types';
import { simplify, restrictionGroupsFromText } from './reqTree';

const SECTION_RE = /\b(Prereq|Pre-req|Prerequisite|Coreq|Co-req|Corequisite|Antireq|Anti-req|Antirequisite)s?\s*:/gi;

/** Parse a whole requirementsDescription string. Returns null for empty input. */
export function parseRequirementsText(text: string | null | undefined): ReqNode | null {
  if (!text || !text.trim()) return null;
  const clean = text
    .replace(/\s+/g, ' ')
    // Typos seen in real data: "ENGL109" -> "ENGL 109", "ECE2 52" -> "ECE 252",
    // "241CS/241E" -> "241/241E".
    .replace(/\b([A-Z]{2,8})(\d) (\d{2})\b/g, '$1 $2$3')
    .replace(/\b([A-Z]{2,8})(\d{3}[A-Z]?)\b/g, '$1 $2')
    .replace(/\b(\d{3})[A-Z]{2,8}(?=\/)/g, '$1')
    // Cross-listed codes written "EMLS/ENGL 129R" or "CIVE/ENVE/GEOE 392" -> "EMLS 129R/ENGL 129R"
    .replace(/\b((?:[A-Z]{2,8}\/)+[A-Z]{2,8}) ?(\d{3}[A-Z]?)\b/g, (_m, subs: string, num: string) =>
      subs
        .split('/')
        .map((x) => `${x} ${num}`)
        .join('/'),
    )
    .trim();
  const sections: { label: string; body: string }[] = [];
  const matches = [...clean.matchAll(SECTION_RE)];
  if (matches.length === 0) {
    sections.push({ label: 'prereq', body: clean });
  } else {
    const lead = clean.slice(0, matches[0].index).trim();
    if (lead) sections.push({ label: 'prereq', body: lead });
    matches.forEach((m, i) => {
      const start = (m.index ?? 0) + m[0].length;
      const end = i + 1 < matches.length ? matches[i + 1].index : clean.length;
      const label = m[1].toLowerCase().replace('-', '');
      sections.push({
        label: label.startsWith('pre') ? 'prereq' : label.startsWith('co') ? 'coreq' : 'antireq',
        body: clean.slice(start, end).trim(),
      });
    });
  }

  const items: ReqNode[] = [];
  for (const s of sections) {
    const body = s.body.replace(/[\s.;,]+$/, '').trim();
    if (!body) continue;
    if (s.label === 'antireq') items.push(...parseAntireq(body));
    else if (s.label === 'coreq') {
      for (const clause of splitClauses(body)) {
        const node = parseClause(clause);
        if (node.kind === 'restriction' || node.kind === 'raw' || node.kind === 'level') items.push(node);
        else items.push({ kind: 'coreq', req: node });
      }
    } else {
      for (const clause of splitClauses(body)) items.push(parseClause(clause));
    }
  }
  return simplify({ kind: 'all', items });
}

// ---------------------------------------------------------------------------
// Clauses

/** Split at `;` and sentence-ending `.` outside parentheses; tolerate unbalanced parentheses. */
export function splitClauses(body: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    const endsSentence = ch === '.' && (i + 1 === body.length || /\s/.test(body[i + 1]));
    if (depth === 0 && (ch === ';' || endsSentence)) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  // A clause that starts with "or" continues the previous one: "A, B; or (C and D)".
  for (let k = out.length - 1; k > 0; k--) {
    if (/^or\b/i.test(out[k])) {
      out[k - 1] = `(${out[k - 1]}) ${out[k]}`;
      out.splice(k, 1);
    }
  }
  // Unbalanced "(" swallowed the rest: split at every ";" instead.
  if (depth > 0 || out.some((c) => count(c, '(') !== count(c, ')'))) {
    return body
      .split(/;|\.\s/)
      .map((c) => balance(c.trim()))
      .filter(Boolean);
  }
  return out;
}

function count(s: string, ch: string): number {
  return s.split(ch).length - 1;
}

/** Drop unmatched parentheses. */
function balance(s: string): string {
  let depth = 0;
  let out = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') {
      if (depth === 0) continue;
      depth--;
    }
    out += ch;
  }
  while (depth-- > 0) {
    const i = out.lastIndexOf('(');
    out = out.slice(0, i) + out.slice(i + 1);
  }
  return out.trim();
}

const COURSE_IN_TEXT = /\b[A-Z]{2,8} ?\d{3}[A-Z]?\b/;
const RESTRICTION_WORDS =
  /\b(students?|not open|open only|only open|open to|only|honours|hon|program|faculty|faculties|plan|majors?|option|specialization|engineering|BCFM|BSE|BCS|BMath)\b/i;
/** Requirements that are not courses: milestones, unit counts, "200-level STAT course". */
const NON_COURSE = /\bmilestone\b|\bunits?\b|\b\d00-level\b/i;
const LEVEL_ONLY = /^(?:level|lev|levge)?\s*(?:at least\s*)?(\d[AB])\b\s*([^()]*)$/i;
const AVERAGE = /\baverage\b/i;

function parseClause(clause: string): ReqNode {
  const c = clause
    .trim()
    .replace(/^\(?for [^)]*? students\)?\s*/i, '')
    .replace(/(\d)(or|and)(\d)/gi, '$1 $2 $3');
  if (!COURSE_IN_TEXT.test(c) && AVERAGE.test(c)) return { kind: 'external', text: c };
  if (!COURSE_IN_TEXT.test(c) && NON_COURSE.test(c)) return { kind: 'external', text: c };
  // "CO 255, CO 365 Cumulative overall average of at least 80%": courses, then an average.
  const avg = COURSE_IN_TEXT.test(c) ? c.search(/\b(cumulative|overall|major)\b[^;]*\baverage\b/i) : -1;
  if (avg > 0) {
    return simplify({ kind: 'all', items: [parseClause(c.slice(0, avg)), { kind: 'external', text: c.slice(avg).trim() }] });
  }
  const level = LEVEL_ONLY.exec(c);
  if (level) return levelNode(level[1], level[2], c);
  if (!COURSE_IN_TEXT.test(c) && RESTRICTION_WORDS.test(c) && !/\b4U\b/.test(c)) return restrictionNode(c);
  if (!COURSE_IN_TEXT.test(c) && /\b4U\b|\bOAC\b|grade 12/i.test(c)) {
    return simplify({
      kind: 'oneOf',
      items: c.split(/\s+or\s+/i).map((t) => ({ kind: 'external', text: t.trim() })),
    });
  }
  try {
    return new ExprParser(c).parse();
  } catch {
    return { kind: 'raw', text: c };
  }
}

function levelNode(level: string, rest: string, text: string): ReqNode {
  const program = rest.replace(/\b(students?|only)\b/gi, '').trim();
  return program
    ? { kind: 'level', level: level.toUpperCase(), program, text }
    : { kind: 'level', level: level.toUpperCase(), text };
}

export function restrictionNode(text: string): ReqNode {
  const mode: 'only' | 'not' = /\bnot open\b|\bnot available\b/i.test(text) ? 'not' : 'only';
  const body = text
    .replace(/^prereq:?/i, '')
    .replace(/\b(not open to|open only to|only open to|open to|enrolled in|restricted to)\b/gi, '')
    .replace(/\bstudents in the following (faculties|programs|plans)\s*:?/gi, '')
    .replace(/\b(students?|only)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const groups = restrictionGroupsFromText(body);
  return { kind: 'restriction', mode, groups, text };
}

// ---------------------------------------------------------------------------
// Antirequisites

function parseAntireq(body: string): ReqNode[] {
  const out: ReqNode[] = [];
  for (const clause of splitClauses(body)) {
    if (/\bnot open\b/i.test(clause) || (!COURSE_IN_TEXT.test(clause) && RESTRICTION_WORDS.test(clause))) {
      out.push(restrictionNode(/not open/i.test(clause) ? clause : `Not open to ${clause}`));
      continue;
    }
    const courses = extractCodes(clause);
    out.push({ kind: 'antireq', courses, text: clause });
  }
  return out;
}

/** Every course code in a text, with bare numbers inheriting the previous subject ("CS 240/240E, 241"). */
export function extractCodes(text: string): string[] {
  const out: string[] = [];
  let subject = '';
  const re = /\b([A-Z]{2,8})\s?(\d{3}[A-Z]?)\b|\b(\d{3}[A-Z]?)\b/g;
  for (const m of text.matchAll(re)) {
    if (m[1]) {
      subject = m[1];
      out.push(`${m[1]} ${m[2]}`);
    } else if (subject && m[3]) {
      out.push(`${subject} ${m[3]}`);
    }
  }
  return [...new Set(out)];
}

// ---------------------------------------------------------------------------
// Expressions

type Tok =
  | { t: 'lp' }
  | { t: 'rp' }
  | { t: 'sep'; ch: ',' | ';' | 'and' }
  | { t: 'or' }
  | { t: 'slash' }
  | { t: 'oneof' }
  | { t: 'grade'; n: number }
  | { t: 'course'; code: string }
  | { t: 'num'; num: string }
  | { t: 'level'; level: string; program: string }
  | { t: 'ext'; text: string }
  | { t: 'restrict'; text: string }
  | { t: 'word'; w: string };

const FILLER = new Set([
  'a', 'an', 'the', 'grade', 'of', 'at', 'least', 'minimum', 'with', 'in', 'higher', 'either', 'each',
  'following', 'is', 'required', 'credit', 'for', 'courses', 'course', 'completed', 'complete', 'have',
  'received', 'obtained', 'earned', 'any', 'equivalent', 'from',
]);

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let s = src.replace(/\bor higher\b/gi, ' ').replace(/\bor better\b/gi, ' ');
  // "A or for Mathematics students one of B, C" -> "A or (Mathematics students only and one of B, C)".
  s = s.replace(/\bor for ([A-Z][A-Za-z ]*?) students one of ([^;)]*)/g, (_m, who: string, rest: string) => ` or ( \u0001${who} students only\u0002 and one of ${rest} )`);
  // Programs listed as alternatives to courses: "Software Engineering Option",
  // "BMath (CS) Bioinformatics Specialization", "Honours Software Engineering".
  s = s.replace(
    /\b(?:(?:BCS|BMath(?: \(CS\))?)\s+)?(?:[A-Z][A-Za-z]+\s+)+(?:Option|Specialization)\b|\bHonours(?:\s+(?!or\b|and\b)[A-Z][A-Za-z]+)+/g,
    (m) => ` \u0001${m} only\u0002 `,
  );
  // Embedded restriction / level / external phrases run to the next separator.
  s = s.replace(/\b(not open to|open only to|only open to)\b[^;)]*/gi, (m) => ` \u0001${m.replace(/[\u0001\u0002]/g, '')}\u0002 `);
  const re =
    /\u0001([^\u0002]*)\u0002|(\()|(\))|(,|;|&)|(\/)|\b(one of|1 of|one)\b|\b(and)\b|\b(or)\b|(\d{2,3})\s?%|\blevel at least (\d[AB])\b((?:\s+(?:or\s+)?(?![A-Z]{2,8}\s?\d)(?!or\b|and\b)[A-Za-z][A-Za-z/&'.-]*)*)|\b(4U [A-Z][A-Za-z ]*?)(?=\s+or\b|\s*[,;)]|$)|\b([A-Z]{2,8})\s?(\d{3}[A-Z]?)\b|\b(\d{3}[A-Z]?)\b|([A-Za-z][A-Za-z'.-]*)/gi;
  for (const m of s.matchAll(re)) {
    if (m[1] !== undefined) toks.push({ t: 'restrict', text: m[1].trim() });
    else if (m[2]) toks.push({ t: 'lp' });
    else if (m[3]) toks.push({ t: 'rp' });
    else if (m[4]) toks.push({ t: 'sep', ch: m[4] === ',' ? ',' : m[4] === ';' ? ';' : 'and' });
    else if (m[5]) toks.push({ t: 'slash' });
    else if (m[6]) toks.push({ t: 'oneof' });
    else if (m[7]) toks.push({ t: 'sep', ch: 'and' });
    else if (m[8]) toks.push({ t: 'or' });
    else if (m[9]) toks.push({ t: 'grade', n: Number(m[9]) });
    else if (m[10]) toks.push({ t: 'level', level: m[10].toUpperCase(), program: (m[11] ?? '').trim() });
    else if (m[12]) toks.push({ t: 'ext', text: m[12].trim() });
    else if (m[13] && m[13] === m[13].toUpperCase()) toks.push({ t: 'course', code: `${m[13]} ${m[14].toUpperCase()}` });
    else if (m[13]) {
      // Lower-case word followed by digits, e.g. "grade 60" - treat word and number separately.
      toks.push({ t: 'word', w: m[13] });
      toks.push({ t: 'num', num: m[14] });
    } else if (m[15]) toks.push({ t: 'num', num: m[15].toUpperCase() });
    else if (m[16]) {
      const w = m[16].toLowerCase().replace(/\.$/, '');
      if (!FILLER.has(w)) toks.push({ t: 'word', w: m[16] });
    }
  }
  return toks;
}

class ExprParser {
  private toks: Tok[];
  private i = 0;
  private subject = '';

  constructor(private src: string) {
    this.toks = tokenize(src);
    if (this.toks.some((t) => t.t === 'word')) throw new Error('unknown words');
  }

  parse(): ReqNode {
    const node = this.andList(false);
    if (this.i < this.toks.length) throw new Error('trailing tokens in ' + this.src);
    return simplify(node);
  }

  private peek(): Tok | undefined {
    return this.toks[this.i];
  }

  private andList(inParens: boolean): ReqNode {
    const items: ReqNode[] = [this.orExpr()];
    for (;;) {
      const t = this.peek();
      if (!t || (t.t === 'rp' && inParens)) break;
      if (t.t === 'sep') {
        this.i++;
        if (this.peek()?.t === 'or') {
          // "(A and B), or C": the "or" joins the previous item with the next one.
          this.i++;
          if (!this.peek() || this.peek()?.t === 'rp') break;
          const prev = items.pop()!;
          const next = this.orExpr();
          const left = prev.kind === 'oneOf' ? prev.items : [prev];
          const right = next.kind === 'oneOf' ? next.items : [next];
          items.push({ kind: 'oneOf', items: [...left, ...right] });
          continue;
        }
        if (!this.peek() || this.peek()?.t === 'rp') break;
        items.push(this.orExpr());
        continue;
      }
      if (t.t === 'rp') throw new Error('unbalanced )');
      // Adjacent units with no separator, e.g. "CS 341 CS 350": treat as and.
      items.push(this.orExpr());
    }
    return { kind: 'all', items };
  }

  private orExpr(): ReqNode {
    const items: ReqNode[] = [this.unit()];
    while (this.peek()?.t === 'or') {
      this.i++;
      items.push(this.unit());
    }
    return items.length === 1 ? items[0] : { kind: 'oneOf', items };
  }

  /** "One of A, B, C or D": commas and "or" both separate options, until ";" or ")". */
  private oneOfList(): ReqNode {
    const items: ReqNode[] = [this.unit()];
    for (;;) {
      const t = this.peek();
      if (!t) break;
      const next = this.toks[this.i + 1];
      if (t.t === 'or' || (t.t === 'sep' && t.ch === ',' && next && next.t !== 'oneof')) {
        this.i++;
        if (this.peek()?.t === 'or') this.i++;
        items.push(this.unit());
        continue;
      }
      break;
    }
    return { kind: 'oneOf', items };
  }

  private unit(): ReqNode {
    let grade: number | undefined;
    if (this.peek()?.t === 'grade') {
      grade = (this.toks[this.i++] as { n: number }).n;
    }
    let node = this.primary();
    const after = this.peek();
    if (after?.t === 'grade') {
      this.i++;
      node = withGrade(node, after.n);
    }
    if (grade !== undefined) node = withGrade(node, grade);
    return node;
  }

  private primary(): ReqNode {
    const t = this.peek();
    if (!t) throw new Error('unexpected end');
    switch (t.t) {
      case 'lp': {
        this.i++;
        const inner = this.andList(true);
        if (this.peek()?.t === 'rp') this.i++;
        return inner;
      }
      case 'oneof':
        this.i++;
        return this.oneOfList();
      case 'course':
      case 'num': {
        this.i++;
        const first = this.courseFrom(t);
        const alts: ReqNode[] = [first];
        while (this.peek()?.t === 'slash') {
          this.i++;
          const n = this.peek();
          if (!n || (n.t !== 'course' && n.t !== 'num')) throw new Error('bad slash');
          this.i++;
          alts.push(this.courseFrom(n));
        }
        return alts.length === 1 ? first : { kind: 'oneOf', items: alts };
      }
      case 'level':
        this.i++;
        return levelNode(t.level, t.program, `Level at least ${t.level}${t.program ? ' ' + t.program : ''}`);
      case 'ext':
        this.i++;
        return { kind: 'external', text: t.text };
      case 'restrict':
        this.i++;
        return restrictionNode(t.text);
      default:
        throw new Error('unexpected token ' + t.t);
    }
  }

  private courseFrom(t: Tok): ReqNode {
    if (t.t === 'course') {
      this.subject = t.code.split(' ')[0];
      return { kind: 'course', code: t.code };
    }
    if (t.t === 'num') {
      if (!this.subject) throw new Error('number without subject');
      return { kind: 'course', code: `${this.subject} ${t.num}` };
    }
    throw new Error('not a course');
  }
}

function withGrade(node: ReqNode, n: number): ReqNode {
  if (node.kind === 'course') return { ...node, minGrade: n };
  if (node.kind === 'oneOf' || node.kind === 'all') return { ...node, items: node.items.map((i) => withGrade(i, n)) };
  return node;
}
