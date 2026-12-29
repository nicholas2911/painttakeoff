/**
 * Project persistence:
 *  - meta in localStorage (pt:v1:projects): id, name, company, notes,
 *    fingerprint, selected page indices, page count, thumbnail, dates.
 *  - the PDF bytes and the card's picture in IndexedDB (reopens even if the
 *    user moves the file).
 * Per-page scales/measurements stay keyed by pdf fingerprint + ORIGINAL
 * page index — untouched by this layer.
 */

import { readBid, type BidInfo } from '../bids';
import type { Province } from '../invoice/business';
import { keysOf, type PlanFile } from './planFiles';

export interface ProjectMeta {
  id: string;
  name: string;
  company: string;
  notes: string;
  /** Where the job is, when it isn't your own province (sales tax). */
  province?: Province;
  fingerprint: string;
  /** Original page indices (0-based) selected into the project, in order. */
  pages: number[];
  numPages: number;
  /** Its PDFs. Absent on projects saved when there could only be one. */
  files?: PlanFile[];
  /** The next page number to give out: numbers aren't used twice. */
  nextPage?: number;
  /** The card's picture, on older projects (see moveThumbs). */
  thumbDataUrl?: string;
  createdAt: number;
  modifiedAt: number;
  openedAt?: number;
  /** Where its bid stands; none = still being worked on. */
  bid?: BidInfo;
}

export const newId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Most recently worked on first. */
export function recentFirst(projects: ProjectMeta[]): ProjectMeta[] {
  const at = (p: ProjectMeta) => Math.max(p.openedAt ?? 0, p.modifiedAt);
  return [...projects].sort((a, b) => at(b) - at(a));
}

const META_KEY = 'pt:v1:projects';
/** The list once more, without the pictures, in case the first is damaged. */
const SPARE_KEY = 'pt:v1:projects-spare';
const DB_NAME = 'painttakeoff';
const STORE = 'pdfs';

// A single cached connection — openDb() was called fresh on every save/
// load/delete and never closed, leaking a connection per call over a
// long session.
let dbPromise: Promise<IDBDatabase> | null = null;

/** The sound projects in a saved list (null: none, or it can't be read), and
 *  whether that is all of them. */
function readList(key: string): { list: ProjectMeta[]; whole: boolean } | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? 'null') as ProjectMeta[] | null;
    if (!Array.isArray(parsed)) return null;
    const list = parsed.filter((p) => p && typeof p.id === 'string' && typeof p.fingerprint === 'string' && Array.isArray(p.pages)).map((p) => ('bid' in p ? { ...p, bid: readBid(p.bid) } : p));
    return { list, whole: list.length === parsed.length };
  } catch {
    return null;
  }
}

export function loadProjects(): ProjectMeta[] {
  const saved = readList(META_KEY);
  if (saved?.whole) return saved.list;
  // Gone or damaged: every project would seem lost, and the next save would
  // make it so.
  const good = saved?.list ?? [];
  const spare = (readList(SPARE_KEY)?.list ?? []).filter((p) => !good.some((q) => q.id === p.id));
  const all = [...good, ...spare];
  if (all.length) saveProjects(all);
  return all;
}

/** Whether it was saved (not when the storage is full). */
export function saveProjects(projects: ProjectMeta[]): boolean {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(projects));
  } catch {
    return false;
  }
  try {
    localStorage.setItem(SPARE_KEY, JSON.stringify(projects.map((p) => ({ ...p, thumbDataUrl: undefined }))));
  } catch {
    /* the list itself is saved */
  }
  return true;
}

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null; // let a later call retry instead of caching the failure
        reject(req.error);
      };
    });
  }
  return dbPromise;
}

export async function savePdfBytes(id: string, data: ArrayBuffer): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(data, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error); // the disk is full
  });
}

export async function loadPdfBytes(id: string): Promise<ArrayBuffer | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(id);
    req.onsuccess = () => resolve((req.result as ArrayBuffer | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function deletePdfBytes(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// ---------- card pictures: kept beside the PDFs, so they don't use up the
// small storage the measurements are in ----------
const thumbKey = (id: string) => `thumb:${id}`;
const thumbs = new Map<string, string>();

export function knownThumbs(): ReadonlyMap<string, string> {
  return thumbs;
}

/** Read the pictures of these projects; true when there are new ones. */
export async function readThumbs(ids: string[]): Promise<boolean> {
  const want = ids.filter((id) => !thumbs.has(id));
  if (!want.length) return false;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    let any = false;
    const tx = db.transaction(STORE, 'readonly');
    for (const id of want) {
      const req = tx.objectStore(STORE).get(thumbKey(id));
      req.onsuccess = () => {
        if (typeof req.result !== 'string') return;
        thumbs.set(id, req.result);
        any = true;
      };
    }
    tx.oncomplete = () => resolve(any);
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveThumbs(pictures: [string, string][]): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    for (const [id, url] of pictures) tx.objectStore(STORE).put(url, thumbKey(id));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  for (const [id, url] of pictures) thumbs.set(id, url);
}

export async function deleteThumb(id: string): Promise<void> {
  thumbs.delete(id);
  await deletePdfBytes(thumbKey(id));
}

/** Older projects kept the picture in the project list: move it out. */
export async function moveThumbs(): Promise<boolean> {
  const old = loadProjects().flatMap((p): [string, string][] => (p.thumbDataUrl ? [[p.id, p.thumbDataUrl]] : []));
  if (!old.length) return false;
  await saveThumbs(old);
  const moved = new Set(old.map(([id]) => id));
  // The list as it is now: it may have changed while they were saved.
  saveProjects(loadProjects().map((p) => (moved.has(p.id) ? { ...p, thumbDataUrl: undefined } : p)));
  return true;
}

/** Saved rows that name any of these ids (a PDF fingerprint or a project
 *  id) as one of their `:`-separated parts — every per-page and per-project
 *  row, whichever tool wrote it. The project list itself is never included. */
export function keysNaming(ids: string[]): string[] {
  const out: string[] = [];
  if (ids.length === 0) return out;
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k || !k.startsWith('pt:v1:') || k === META_KEY) continue;
    const parts = k.split(':');
    if (ids.some((id) => parts.includes(id))) out.push(k);
  }
  return out;
}

/** Remove a project's saved rows: everything keyed by its id (quote
 *  settings, add-ons, paint codes, proposal, options, notes, invoices…) and,
 *  when `fingerprint` is given, the per-page rows of its PDF (scales,
 *  measurements, settings, scratch, page names). */
export function deleteProjectData(fingerprint: string | null, projectId: string): void {
  try {
    const doomed = keysNaming(fingerprint === null ? [projectId] : [fingerprint, projectId]);
    doomed.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* non-fatal */
  }
}

/** Give a project's measurements a home of their own, before its PDFs change:
 *  until then another project made from the same PDF may be using them too.
 *  Throws (nothing changed) when there isn't room. */
export function ownRows(project: ProjectMeta): { fingerprint: string; undo(): void; dropOld(): void } {
  const old = project.fingerprint;
  const shared = loadProjects().some((p) => p.id !== project.id && p.fingerprint === old);
  if (old.startsWith('p-') && !shared) return { fingerprint: old, undo: () => {}, dropOld: () => {} };
  const fingerprint = `p-${newId()}`;
  const from = keysNaming([old]);
  const made: string[] = [];
  const undo = () => made.forEach((k) => localStorage.removeItem(k));
  try {
    for (const k of from) {
      const key = k
        .split(':')
        .map((part) => (part === old ? fingerprint : part))
        .join(':');
      made.push(key);
      localStorage.setItem(key, localStorage.getItem(k) ?? '');
    }
  } catch (err) {
    undo();
    throw err;
  }
  return { fingerprint, undo, dropOld: () => !shared && from.forEach((k) => localStorage.removeItem(k)) };
}

/** Forget everything saved for these pages. */
export function deletePageData(fingerprint: string, pages: number[]): void {
  const gone = new Set(pages.map(String));
  for (const k of keysNaming([fingerprint])) {
    const parts = k.split(':');
    if (gone.has(parts[parts.indexOf(fingerprint) + 1])) localStorage.removeItem(k);
  }
}

export function deleteProject(id: string): void {
  const project = loadProjects().find((p) => p.id === id);
  const remaining = loadProjects().filter((p) => p.id !== id);
  saveProjects(remaining);
  for (const key of project ? keysOf(project) : [id]) void deletePdfBytes(key).catch(() => {});
  void deleteThumb(id).catch(() => {});
  if (!project) return;
  // Per-page data is keyed by PDF fingerprint, so a second project made from
  // the same PDF shares it — only wipe it when no other project uses it.
  const shared = remaining.some((p) => p.fingerprint === project.fingerprint);
  deleteProjectData(shared ? null : project.fingerprint, id);
}
