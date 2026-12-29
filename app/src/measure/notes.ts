import type { PagePoint } from '../types';

/** What someone writes or highlights on a sheet. Never measured or priced. */
export type NoteColor = 'yellow' | 'red' | 'green' | 'blue';
export const NOTE_COLORS: Record<NoteColor, { name: string; line: string; paper: string; tint: string }> = {
  yellow: { name: 'Yellow', line: '#b98900', paper: '#fff6cf', tint: 'rgba(255, 213, 0, 0.35)' },
  red: { name: 'Red', line: '#c23b3b', paper: '#ffe6e3', tint: 'rgba(235, 64, 52, 0.26)' },
  green: { name: 'Green', line: '#23804a', paper: '#e2f5e8', tint: 'rgba(46, 174, 96, 0.28)' },
  blue: { name: 'Blue', line: '#2463b8', paper: '#e3eefc', tint: 'rgba(43, 122, 224, 0.26)' },
};

export interface PlanNote {
  id: string;
  /** Where it points (page points); a highlight's top left. */
  x: number;
  y: number;
  /** A highlight's size; a note on its own has none. */
  w?: number;
  h?: number;
  text: string;
  color: NoteColor;
  createdAt: number;
}

/** By project page. */
export type PlanNotes = Record<number, PlanNote[]>;

const PREFIX = 'pt:v1:notes:';
export const MOST_LETTERS = 600;

function readNotes(raw: string | null): PlanNote[] {
  try {
    const list: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.flatMap((n: Partial<PlanNote> | null) =>
      // One with nothing written was still being started when the app closed.
      n && typeof n.id === 'string' && Number.isFinite(n.x) && Number.isFinite(n.y) && (n.w || String(n.text ?? '').trim())
        ? [{ ...(n as PlanNote), text: typeof n.text === 'string' ? n.text.slice(0, MOST_LETTERS) : '', color: n.color && n.color in NOTE_COLORS ? n.color : 'yellow' }]
        : [],
    );
  } catch {
    return [];
  }
}

export function loadNotes(fingerprint: string): PlanNotes {
  const out: PlanNotes = {};
  const start = `${PREFIX}${fingerprint}:`;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k?.startsWith(start)) continue;
    const list = readNotes(localStorage.getItem(k));
    if (list.length) out[Number(k.slice(start.length))] = list;
  }
  return out;
}

/** False when this computer's storage for the app is full. */
export function saveNotes(fingerprint: string, page: number, notes: readonly PlanNote[]): boolean {
  const key = `${PREFIX}${fingerprint}:${page}`;
  try {
    if (notes.length) localStorage.setItem(key, JSON.stringify(notes));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** Words into lines no wider than `width`; a word too long is cut. */
export function wrapped(text: string, width: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const line of text.split('\n')) {
    let now = '';
    for (let word of line.split(/\s+/).filter(Boolean)) {
      const next = now ? `${now} ${word}` : word;
      if (measure(next) <= width) {
        now = next;
        continue;
      }
      if (now) out.push(now);
      while (measure(word) > width && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && measure(word.slice(0, n)) > width) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      now = word;
    }
    out.push(now);
  }
  return out;
}

export interface NoteBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface NoteStyle {
  sx(p: PagePoint): number;
  sy(p: PagePoint): number;
  /** How much bigger than on screen. */
  k: number;
  selectedId?: string | null;
  /** Lines shown of a long note, unless it's picked. All of them on paper. */
  most?: number;
  /** On paper: the drawing's size, so no note runs off it. */
  within?: { w: number; h: number };
}

/** The coloured-in boxes: under the measurements. */
export function drawHighlights(ctx: CanvasRenderingContext2D, notes: readonly PlanNote[], o: NoteStyle): void {
  for (const n of notes) {
    if (!n.w || !n.h) continue;
    const a = { x: n.x, y: n.y };
    const b = { x: n.x + n.w, y: n.y + n.h };
    const x = Math.min(o.sx(a), o.sx(b));
    const y = Math.min(o.sy(a), o.sy(b));
    const w = Math.abs(o.sx(b) - o.sx(a));
    const h = Math.abs(o.sy(b) - o.sy(a));
    ctx.fillStyle = NOTE_COLORS[n.color].tint;
    ctx.fillRect(x, y, w, h);
    if (n.id === o.selectedId) {
      ctx.strokeStyle = NOTE_COLORS[n.color].line;
      ctx.lineWidth = 2 * o.k;
      ctx.strokeRect(x, y, w, h);
    }
  }
}

/** The written ones: over everything. Returns where each one is drawn. */
export function drawNotes(ctx: CanvasRenderingContext2D, notes: readonly PlanNote[], o: NoteStyle): NoteBox[] {
  const { k } = o;
  const boxes: NoteBox[] = [];
  for (const n of notes) {
    const c = NOTE_COLORS[n.color];
    if (!n.text.trim()) {
      // Being written right now: show where it points.
      if (!n.w && n.id === o.selectedId) {
        ctx.fillStyle = c.line;
        ctx.beginPath();
        ctx.arc(o.sx(n), o.sy(n), 4 * k, 0, Math.PI * 2);
        ctx.fill();
      }
      continue;
    }
    ctx.font = `500 ${13 * k}px "Segoe UI", system-ui, sans-serif`;
    let lines = wrapped(n.text.trim(), 210 * k, (s) => ctx.measureText(s).width);
    const most = n.id === o.selectedId ? Infinity : (o.most ?? Infinity);
    if (lines.length > most) lines = [...lines.slice(0, most - 1), `${lines[most - 1]}…`];
    const w = Math.max(...lines.map((s) => ctx.measureText(s).width)) + 16 * k;
    const h = (lines.length * 17 + 10) * k;
    // Beside the spot; under a highlight's corner whichever way the sheet is turned.
    const corners = n.w && n.h ? [n, { x: n.x + n.w, y: n.y }, { x: n.x, y: n.y + n.h }, { x: n.x + n.w, y: n.y + n.h }] : [n];
    const px = Math.min(...corners.map(o.sx));
    const py = Math.min(...corners.map(o.sy));
    let x = n.w ? px : px + 10 * k;
    let y = n.w ? py - h - 2 * k : py - h / 2;
    if (o.within) {
      if (x + w > o.within.w) x = n.w ? o.within.w - w : px - 10 * k - w;
      x = Math.max(0, x);
      y = Math.max(0, Math.min(y, o.within.h - h));
    }
    if (!n.w) {
      ctx.fillStyle = c.line;
      ctx.beginPath();
      ctx.arc(px, py, 4 * k, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = c.paper;
    ctx.strokeStyle = c.line;
    ctx.lineWidth = (n.id === o.selectedId ? 2.5 : 1.25) * k;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 4 * k);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#26302b';
    lines.forEach((s, i) => ctx.fillText(s, x + 8 * k, y + (18 + i * 17) * k));
    boxes.push({ id: n.id, x, y, w, h });
  }
  return boxes;
}
