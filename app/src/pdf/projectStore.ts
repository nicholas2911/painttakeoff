/**
 * Project persistence:
 *  - meta in localStorage (pt:v1:projects): id, name, company, notes,
 *    fingerprint, selected page indices, page count, thumbnail, dates.
 *  - the PDF bytes in IndexedDB (reopens even if the user moves the file).
 * Per-page scales/measurements stay keyed by pdf fingerprint + ORIGINAL
 * page index — untouched by this layer.
 */

import type { Province } from '../invoice/business';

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
  thumbDataUrl?: string;
  createdAt: number;
  modifiedAt: number;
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
    const list = parsed.filter((p) => p && typeof p.id === 'string' && typeof p.fingerprint === 'string' && Array.isArray(p.pages));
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

export function deleteProject(id: string): void {
  const project = loadProjects().find((p) => p.id === id);
  const remaining = loadProjects().filter((p) => p.id !== id);
  saveProjects(remaining);
  void deletePdfBytes(id);
  if (!project) return;
  // Per-page data is keyed by PDF fingerprint, so a second project made from
  // the same PDF shares it — only wipe it when no other project uses it.
  const shared = remaining.some((p) => p.fingerprint === project.fingerprint);
  deleteProjectData(shared ? null : project.fingerprint, id);
}
