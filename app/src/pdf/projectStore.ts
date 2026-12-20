/**
 * Project persistence:
 *  - meta in localStorage (pt:v1:projects): id, name, company, notes,
 *    fingerprint, selected page indices, page count, thumbnail, dates.
 *  - the PDF bytes in IndexedDB (reopens even if the user moves the file).
 * Per-page scales/measurements stay keyed by pdf fingerprint + ORIGINAL
 * page index — untouched by this layer.
 */

export interface ProjectMeta {
  id: string;
  name: string;
  company: string;
  notes: string;
  fingerprint: string;
  /** Original page indices (0-based) selected into the project, in order. */
  pages: number[];
  numPages: number;
  thumbDataUrl?: string;
  createdAt: number;
  modifiedAt: number;
}

const META_KEY = 'pt:v1:projects';
const DB_NAME = 'painttakeoff';
const STORE = 'pdfs';

// A single cached connection — openDb() was called fresh on every save/
// load/delete and never closed, leaking a connection per call over a
// long session.
let dbPromise: Promise<IDBDatabase> | null = null;

export function loadProjects(): ProjectMeta[] {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ProjectMeta[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveProjects(projects: ProjectMeta[]): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(projects));
  } catch {
    /* non-fatal */
  }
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
    if (!k || !k.startsWith('pt:v1:') || k === 'pt:v1:projects') continue;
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
