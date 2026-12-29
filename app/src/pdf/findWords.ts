import { Util } from 'pdfjs-dist';
import type { PDFPageProxy } from 'pdfjs-dist';

/**
 * Find words on the drawings. A PDF holds its text in pieces (a word, half a
 * word, one letter), at any angle; pieces on one line are put together, and
 * spaces are left out of the comparing, so "GWB 1" finds "GWB1" and a title
 * spelled out l i k e  t h i s is found too.
 */
export interface TextPiece {
  s: string;
  /** Where it starts, on the line it's written on (page points). */
  x: number;
  y: number;
  /** Which way it runs. */
  ux: number;
  uy: number;
  len: number;
  /** Letter height. */
  h: number;
}

interface Placed extends TextPiece {
  /** Its letters' places in the line's text. */
  from: number;
  to: number;
}

export interface Line {
  text: string;
  parts: Placed[];
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Hit extends Box {
  page: number;
  /** The line it's on, and where in it. */
  text: string;
  from: number;
  to: number;
}

/** Put pieces on one line together, whichever way it runs. */
export function linesFrom(pieces: TextPiece[]): Line[] {
  const byWay = new Map<number, (TextPiece & { a: number; v: number })[]>();
  for (const p of pieces) {
    const way = (Math.round((Math.atan2(p.uy, p.ux) * 180) / Math.PI) + 360) % 360;
    const list = byWay.get(way) ?? [];
    if (!list.length) byWay.set(way, list);
    list.push({ ...p, a: p.x * p.ux + p.y * p.uy, v: p.y * p.ux - p.x * p.uy });
  }
  const out: Line[] = [];
  for (const list of byWay.values()) {
    list.sort((p, q) => p.v - q.v);
    const rows: (typeof list)[] = [];
    for (const p of list) {
      const row = rows[rows.length - 1];
      if (row && Math.abs(row[0].v - p.v) < 0.35 * Math.max(row[0].h, p.h)) row.push(p);
      else rows.push([p]);
    }
    for (const row of rows) {
      row.sort((p, q) => p.a - q.a);
      let line: Line | null = null;
      let end = 0;
      for (const p of row) {
        const last: Placed | undefined = line?.parts[line.parts.length - 1];
        const gap = p.a - end;
        const h = last ? Math.max(last.h, p.h) : p.h;
        // The same words drawn twice for a bold look.
        if (last && last.s === p.s && Math.abs(gap + last.len) < 0.2 * h) continue;
        if (!line || !last || gap > 1.3 * h || gap < -0.6 * h) out.push((line = { text: '', parts: [] }));
        else if (gap > 0.18 * h && !line.text.endsWith(' ') && !p.s.startsWith(' ')) line.text += ' ';
        const from = line.text.length;
        line.text += p.s;
        line.parts.push({ ...p, from, to: line.text.length });
        end = p.a + p.len;
      }
    }
  }
  return out;
}

/** Same letter for letter, so places stay put. */
const plain = (s: string) =>
  [...s].map((whole) => {
    if (whole.length !== 1) return '?'.repeat(whole.length);
    const c = whole.toLowerCase()[0]; // İ is two letters in lower case
    return '’‘′`´'.includes(c) ? "'" : '“”″'.includes(c) ? '"' : c === '×' ? 'x' : '–—‐‑−'.includes(c) ? '-' : c;
  }).join('');
/** Without its spaces, and where each letter was. */
function packed(s: string): { s: string; at: number[] } {
  let out = '';
  const at: number[] = [];
  const p = plain(s);
  for (let i = 0; i < p.length; i++) {
    if (/\s/.test(p[i])) continue;
    out += p[i];
    at.push(i);
  }
  return { s: out, at };
}

const letter = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);

/** The box around some of a line's letters. */
export function boxOf(line: Line, from: number, to: number): Box {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const p of line.parts) {
    const a = Math.max(from, p.from);
    const b = Math.min(to, p.to);
    if (a >= b) continue;
    const n = p.to - p.from;
    for (const along of [((a - p.from) / n) * p.len, ((b - p.from) / n) * p.len])
      for (const up of [-0.22 * p.h, 0.85 * p.h]) {
        xs.push(p.x + p.ux * along + p.uy * up);
        ys.push(p.y + p.uy * along - p.ux * up);
      }
  }
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

const joinBoxes = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/** Every place `query` is written, top to bottom. `whole`: not as a part of
 *  a longer word. */
export function findIn(lines: Line[], query: string, whole: boolean, page: number): Hit[] {
  const q = packed(query).s;
  if (!q) return [];
  const hits: Hit[] = [];
  const packs = lines.map((l) => packed(l.text));
  lines.forEach((line, n) => {
    const p = packs[n];
    for (let i = p.s.indexOf(q); i !== -1; i = p.s.indexOf(q, i + q.length)) {
      const from = p.at[i];
      const to = p.at[i + q.length - 1] + 1;
      if (whole && ((letter(q[0]) && letter(line.text[from - 1])) || (letter(q[q.length - 1]) && letter(line.text[to])))) continue;
      hits.push({ page, text: line.text, from, to, ...boxOf(line, from, to) });
    }
  });
  // Several words can run on to the next line: HOBBY over ROOM.
  if (/\S\s+\S/.test(query)) {
    const boxes = lines.map((l) => boxOf(l, 0, l.text.length));
    lines.forEach((a, i) => {
      const A = packs[i].s;
      const first = a.parts[0];
      if (!A || Math.abs(first.uy) > 0.1) return;
      lines.forEach((b, j) => {
        const down = b.parts[0].y - first.y;
        if (i === j || Math.abs(b.parts[0].uy) > 0.1 || down < 0.6 * first.h || down > 2.2 * first.h) return;
        if (boxes[j].x > boxes[i].x + boxes[i].w || boxes[i].x > boxes[j].x + boxes[j].w) return;
        const both = A + packs[j].s;
        for (let k = Math.max(0, A.length - q.length + 1); k < A.length; k++) {
          if (!both.startsWith(q, k)) continue;
          const from = packs[i].at[k];
          const to = packs[j].at[k + q.length - A.length - 1] + 1;
          // The line breaks where the words do.
          if (whole && (letter(a.text[from - 1]) || letter(b.text[to]))) continue;
          const text = `${a.text.trimEnd()} ${b.text}`;
          hits.push({ page, text, from, to: a.text.trimEnd().length + 1 + to, ...joinBoxes(boxOf(a, from, a.text.length), boxOf(b, 0, to)) });
        }
      });
    });
  }
  return hits.sort((a, b) => a.y - b.y || a.x - b.x);
}

export async function readLines(page: PDFPageProxy): Promise<Line[]> {
  const tc = await page.getTextContent();
  const vp = page.getViewport({ scale: 1 });
  const pieces: TextPiece[] = [];
  for (const it of tc.items) {
    if (!('str' in it) || !it.str.trim()) continue;
    const t = Util.transform(vp.transform, it.transform);
    const k = Math.hypot(t[0], t[1]) || 1;
    pieces.push({ s: it.str.replace(/\s+/g, ' '), x: t[4], y: t[5], ux: t[0] / k, uy: t[1] / k, len: it.width * page.userUnit, h: Math.hypot(t[2], t[3]) || 6 });
  }
  return linesFrom(pieces);
}
