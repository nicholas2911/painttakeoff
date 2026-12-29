/**
 * Reads a table out of an Excel (.xlsx) or CSV file from someone else. Our
 * Excel library only writes: its npm version has known holes when reading a
 * file made to attack it, and a price list needs only the words and numbers.
 */
export type SheetCell = string | number;
export interface Sheet {
  name: string;
  rows: SheetCell[][];
}

export class SheetError extends Error {}

const MAX_ROWS = 100_000;
const MAX_COLS = 60;
const MAX_BYTES = 150e6;

/** The files inside a zip, by name, unpacked when asked for. */
function zipEntries(buf: ArrayBuffer): Map<string, () => Promise<string>> {
  const v = new DataView(buf);
  let end = -1;
  for (let i = buf.byteLength - 22; i >= 0 && i > buf.byteLength - 66_000; i--)
    if (v.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) throw new SheetError('That file isn’t an Excel file the app can read.');
  const out = new Map<string, () => Promise<string>>();
  let at = v.getUint32(end + 16, true);
  let budget = MAX_BYTES;
  for (let n = v.getUint16(end + 10, true); n > 0 && at + 46 <= buf.byteLength && v.getUint32(at, true) === 0x02014b50; n--) {
    const method = v.getUint16(at + 10, true);
    const size = v.getUint32(at + 20, true);
    const nameLen = v.getUint16(at + 28, true);
    const head = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, at + 46, nameLen));
    out.set(name, async () => {
      const from = head + 30 + v.getUint16(head + 26, true) + v.getUint16(head + 28, true);
      const data = new Uint8Array(buf, from, size);
      if (method === 0) return new TextDecoder().decode(data);
      if (method !== 8) throw new SheetError('That Excel file is packed in a way the app can’t read. Save it as CSV and try again.');
      const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const text = new TextDecoder();
      let s = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return s + text.decode();
        budget -= value.length;
        if (budget < 0) {
          void reader.cancel();
          throw new SheetError('That file is too big. Save only the price sheet as its own file and try again.');
        }
        s += text.decode(value, { stream: true });
      }
    });
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return out;
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s: string) =>
  s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
    const code = hex ? parseInt(hex, 16) : dec ? parseInt(dec, 10) : 0;
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : (NAMED[name] ?? all);
  });
/** The words in a cell or shared string, leaving out reading hints. */
const wordsIn = (xml: string) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => plain(m[1])).join('');
const attr = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];

function colOf(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0) - 64;
    if (c < 1 || c > 26) break;
    n = n * 26 + c;
  }
  return n - 1;
}

function sheetRows(xml: string, shared: string[]): SheetCell[][] {
  const rows: SheetCell[][] = [];
  for (const [, body] of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    if (rows.length >= MAX_ROWS) break;
    const row: SheetCell[] = [];
    let next = 0;
    for (const [, tag, inner = ''] of (body ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(tag, 'r');
      const col = ref ? colOf(ref) : next;
      next = col + 1;
      if (col < 0 || col >= MAX_COLS) continue;
      const type = attr(tag, 't');
      const raw = /<v(?:\s[^>]*)?>([^<]*)<\/v>/.exec(inner)?.[1];
      const value: SheetCell =
        type === 's' ? (shared[Number(raw)] ?? '') : type === 'inlineStr' ? wordsIn(inner) : type === 'e' || raw === undefined ? '' : type === 'str' ? plain(raw) : Number(raw);
      while (row.length < col) row.push('');
      row[col] = typeof value === 'number' ? value : value.trim();
    }
    if (row.some((c) => c !== '')) rows.push(row);
  }
  return rows;
}

async function readXlsx(buf: ArrayBuffer): Promise<Sheet[]> {
  const zip = zipEntries(buf);
  const get = async (name: string) => (await zip.get(name)?.()) ?? '';
  const book = await get('xl/workbook.xml');
  if (!book) throw new SheetError('That file isn’t an Excel file the app can read.');
  const rels = new Map([...(await get('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\b([^>]*)>/g)].map((m) => [attr(m[1], 'Id'), attr(m[1], 'Target') ?? '']));
  const shared = [...(await get('xl/sharedStrings.xml')).matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => wordsIn(m[1] ?? ''));
  const out: Sheet[] = [];
  for (const [, tag] of book.matchAll(/<sheet\b([^>]*)>/g)) {
    if (/hidden/i.test(attr(tag, 'state') ?? '')) continue;
    const target = rels.get(attr(tag, 'r:id')) ?? '';
    const xml = await get(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
    const rows = xml ? sheetRows(xml, shared) : [];
    if (rows.length) out.push({ name: plain(attr(tag, 'name') ?? 'Sheet'), rows });
  }
  return out;
}

/** What parts the columns: the mark that is there equally often on most
 *  lines. (Descriptions have commas of their own.) */
function separatorOf(t: string): string {
  const lines = t.replace(/"(?:[^"]|"")*"/g, '').split(/\r?\n/).filter((l) => l.trim());
  // The last line may be cut short.
  if (lines.length > 3) lines.pop();
  let best = { sep: ',', lines: 0, columns: 0 };
  for (const sep of [',', ';', '\t']) {
    const counts = new Map<number, number>();
    for (const l of lines) {
      const n = l.split(sep).length;
      if (n > 1) counts.set(n, (counts.get(n) ?? 0) + 1);
    }
    for (const [columns, n] of counts) if (n > best.lines || (n === best.lines && columns > best.columns)) best = { sep, lines: n, columns };
  }
  return best.sep;
}

export function parseCsv(text: string): SheetCell[][] {
  const t = text.replace(/^\uFEFF/, '');
  const sep = separatorOf(t.slice(0, 20000));
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endRow = () => {
    row.push(cell.trim());
    cell = '';
    if (row.some(Boolean)) rows.push(row);
    row = [];
  };
  for (let i = 0; i < t.length && rows.length < MAX_ROWS; i++) {
    const ch = t[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (t[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && !cell.trim()) {
      cell = '';
      quoted = true;
    } else if (ch === sep) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') endRow();
    else if (ch !== '\r') cell += ch;
  }
  endRow();
  return rows;
}

export async function readSheetFile(file: Blob & { name: string }): Promise<Sheet[]> {
  if (file.size > 60e6) throw new SheetError('That file is too big. Save only the price sheet as its own file and try again.');
  if (/\.xls$/i.test(file.name)) throw new SheetError('That’s the old Excel kind (.xls). Open it in Excel, save it as .xlsx or CSV, and try again.');
  if (/\.pdf$/i.test(file.name)) throw new SheetError('That’s a PDF. Ask the supplier for the same list as an Excel or CSV file.');
  const buf = await file.arrayBuffer();
  const magic = new Uint8Array(buf.slice(0, 2));
  let sheets: Sheet[];
  if (magic[0] === 0x50 && magic[1] === 0x4b) sheets = await readXlsx(buf);
  else {
    // Old Windows exports aren't UTF-8: é comes out wrong unless we notice.
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch {
      text = new TextDecoder('windows-1252').decode(buf);
    }
    if (text.includes('\0')) throw new SheetError('The app can’t read that file. Use Excel (.xlsx) or CSV.');
    sheets = [{ name: file.name, rows: parseCsv(text) }];
  }
  sheets = sheets.filter((s) => s.rows.length > 1);
  if (!sheets.length) throw new SheetError('There’s no table in that file.');
  return sheets;
}
