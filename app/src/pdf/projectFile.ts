/**
 * One-file project backups (.ptproj): the plan PDF plus everything saved
 * for the project — scales, measurements, page names, quote settings,
 * add-ons, invoices, paint codes, notes. For backing up, or moving a job to
 * another computer.
 */
import { filesOf } from './planFiles';
import { deletePdfBytes, keysNaming, knownThumbs, loadPdfBytes, loadProjects, newId, readThumbs, savePdfBytes, saveProjects, saveThumbs, type ProjectMeta } from './projectStore';

export const PROJECT_EXT = '.ptproj';
const FORMAT = 'painttakeoff-project';

export interface ProjectFile {
  format: typeof FORMAT;
  /** 2 when there is more than one PDF, so an older app says to update. */
  version: 1 | 2;
  exportedAt: number;
  project: ProjectMeta;
  /** The plan PDF, base64. */
  pdf: string;
  /** Its other PDFs. */
  more?: { key: string; pdf: string }[];
  /** Saved rows (localStorage key → value) that belong to this project. */
  data: Record<string, string>;
}

/** Keys that belong to a project: per-page rows keyed by the PDF's
 *  fingerprint, and per-project rows keyed by its id. */
function projectKeys(p: ProjectMeta): string[] {
  return keysNaming([p.fingerprint, p.id]);
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64: string): ArrayBuffer {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}

/** A file bigger than this can't be read back in one go. */
const MOST_BYTES = 350 * 1024 * 1024;

export async function exportProject(p: ProjectMeta): Promise<Blob> {
  // Without the old versions: they are only there to compare with.
  const files = filesOf(p).map(({ was: _was, ...f }) => f);
  const pdfs: ArrayBuffer[] = [];
  for (const f of files) {
    const bytes = await loadPdfBytes(f.key);
    if (!bytes) throw new Error('The plan PDF for this project is missing.');
    pdfs.push(bytes);
  }
  if (pdfs.reduce((sum, b) => sum + b.byteLength, 0) > MOST_BYTES) throw new Error('The PDFs in this project are too big for one backup file.');
  await readThumbs([p.id]).catch(() => {});
  const data: Record<string, string> = {};
  for (const k of projectKeys(p)) data[k] = localStorage.getItem(k) ?? '';
  const file: ProjectFile = {
    format: FORMAT,
    version: files.length > 1 ? 2 : 1,
    exportedAt: Date.now(),
    // A lone PDF goes under the project's own id, where an older app looks.
    project: { ...p, files: files.length > 1 ? files : [{ ...files[0], key: p.id }], thumbDataUrl: knownThumbs().get(p.id) ?? p.thumbDataUrl },
    pdf: toBase64(pdfs[0]),
    data,
  };
  if (files.length > 1) file.more = files.slice(1).map((f, i) => ({ key: f.key, pdf: toBase64(pdfs[i + 1]) }));
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

/** "Smith House.ptproj" — safe for Windows file names. */
export function projectFileName(p: ProjectMeta): string {
  const base = (p.name || 'Project').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Project';
  return `${base}${PROJECT_EXT}`;
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Read and check a .ptproj file (nothing is written yet). */
export async function readProjectFile(f: Blob): Promise<ProjectFile> {
  let parsed: ProjectFile;
  try {
    parsed = JSON.parse(await f.text());
  } catch {
    throw new Error('That file isn’t a Pricing Toolbox project.');
  }
  if (parsed?.format !== FORMAT || !parsed.project?.fingerprint || !Array.isArray(parsed.project.pages) || typeof parsed.pdf !== 'string') {
    throw new Error('That file isn’t a Pricing Toolbox project.');
  }
  if (parsed.version > 2) throw new Error('That project was saved by a newer Pricing Toolbox — update the app first.');
  const missing = (parsed.project.files ?? []).slice(1).some((x) => !parsed.more?.some((m) => m.key === x.key && typeof m.pdf === 'string'));
  if (missing) throw new Error('One of that backup’s PDFs is missing from the file.');
  return parsed;
}

/** Write an imported project in as a new project (its own id, and its own
 *  measurements: a project here made from the same PDF isn't touched). */
export async function applyProjectImport(file: ProjectFile, id: string): Promise<ProjectMeta> {
  const names = new Set(loadProjects().map((p) => p.name));
  let name = file.project.name || 'Imported project';
  if (names.has(name)) name = `${name} (imported)`;
  const pdfs = [{ key: file.project.files?.[0]?.key ?? file.project.id, bytes: () => fromBase64(file.pdf) }, ...(file.more ?? []).map((m) => ({ key: m.key, bytes: () => fromBase64(m.pdf) }))];
  return writeProject({ ...file.project, name }, pdfs, file.data ?? {}, id, 'There isn’t enough room to open that backup. Delete old projects from Home, then try again.');
}

/** Rows about how one job went. A copy is a new job: it starts without them. */
const HOW_IT_WENT = new Set(['held', 'invoices', 'changeorders', 'realcost', 'orderlist', 'changes']);

/** "Smith house (copy)", then "(copy 2)". */
export function copyName(name: string, taken: ReadonlySet<string>): string {
  const base = name.replace(/ \(copy(?: \d+)?\)$/, '');
  for (let n = 1; ; n++) {
    const next = `${base} (copy${n > 1 ? ` ${n}` : ''})`;
    if (!taken.has(next)) return next;
  }
}

/** The same job again: its plans, measurements and settings, with a life of
 *  its own. Not sent, not won, and at today's prices. */
export async function copyProject(p: ProjectMeta): Promise<ProjectMeta> {
  // Without the old versions: they are only there to compare with.
  const files = filesOf(p).map(({ was: _was, ...f }) => f);
  const pdfs = files.map((f) => ({
    key: f.key,
    bytes: async () => {
      const b = await loadPdfBytes(f.key);
      if (!b) throw new Error('The plan PDF for this project is missing.');
      return b;
    },
  }));
  await readThumbs([p.id]).catch(() => {});
  const data = Object.fromEntries(projectKeys(p).filter((k) => !HOW_IT_WENT.has(k.split(':')[2])).map((k) => [k, localStorage.getItem(k) ?? '']));
  const { bid: _bid, openedAt: _opened, ...job } = p;
  const now = Date.now();
  // A PDF kept under a name of its own gets a new one: two projects never share a file.
  const fresh = new Map(files.map((f) => [f.key, f.key === p.id ? p.id : `${f.key}-${newId()}`]));
  const id = newId();
  return writeProject(
    { ...job, name: copyName(p.name, new Set(loadProjects().map((x) => x.name))), files: files.map((f) => ({ ...f, key: fresh.get(f.key)! })), createdAt: now, thumbDataUrl: knownThumbs().get(p.id) ?? p.thumbDataUrl },
    pdfs.map((x) => ({ ...x, key: fresh.get(x.key)! })), data, id, 'There isn’t enough room to copy that job. Delete old projects from Home, then try again.',
  );
}

/** Save a project from somewhere else under a new id, with everything in
 *  `data` renamed to match. All of it or none. */
async function writeProject(from: ProjectMeta, bytes: { key: string; bytes(): ArrayBuffer | Promise<ArrayBuffer> }[], data: Record<string, string>, id: string, noRoom: string): Promise<ProjectMeta> {
  const oldId = from.id;
  const oldPrint = from.fingerprint;
  const fingerprint = loadProjects().some((p) => p.fingerprint === oldPrint) ? `p-${newId()}` : oldPrint;
  const renamed = (key: string) =>
    key
      .split(':')
      .map((part) => (part === oldId ? id : part === oldPrint ? fingerprint : part))
      .join(':');
  // Older backups carry the picture in the project; it lives elsewhere now.
  const { thumbDataUrl, ...project } = from;
  const files = project.files?.map((f) => ({ ...f, key: renamed(f.key) }));
  const meta: ProjectMeta = { ...project, id, fingerprint, files, modifiedAt: Date.now() };
  const pdfs = bytes.map((b) => ({ ...b, key: renamed(b.key) }));
  const written: string[] = [];
  try {
    for (const pdf of pdfs) await savePdfBytes(pdf.key, await pdf.bytes());
    for (const [k, v] of Object.entries(data)) {
      if (!k.startsWith('pt:v1:') || typeof v !== 'string') continue;
      const key = renamed(k);
      // Only this project's own rows, whatever else the file may hold.
      if (!key.split(':').some((part) => part === id || part === fingerprint)) continue;
      // A row left by a deleted project is replaced; anything else is new.
      written.push(key);
      localStorage.setItem(key, v);
    }
    if (!saveProjects([meta, ...loadProjects()])) throw new Error('full');
  } catch (err) {
    for (const key of written) localStorage.removeItem(key);
    for (const { key } of pdfs) await deletePdfBytes(key).catch(() => {});
    if (err instanceof Error && /is missing/.test(err.message)) throw err;
    throw new Error(noRoom);
  }
  if (thumbDataUrl) await saveThumbs([[id, thumbDataUrl]]).catch(() => {});
  return meta;
}
