/**
 * One-file project backups (.ptproj): the plan PDF plus everything saved
 * for the project — scales, measurements, page names, quote settings,
 * add-ons, invoices, paint codes, notes. For backing up, or moving a job to
 * another computer.
 */
import { deletePdfBytes, keysNaming, loadPdfBytes, loadProjects, savePdfBytes, saveProjects, type ProjectMeta } from './projectStore';

export const PROJECT_EXT = '.ptproj';
const FORMAT = 'painttakeoff-project';

export interface ProjectFile {
  format: typeof FORMAT;
  version: 1;
  exportedAt: number;
  project: ProjectMeta;
  /** The plan PDF, base64. */
  pdf: string;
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

export async function exportProject(p: ProjectMeta): Promise<Blob> {
  const pdf = await loadPdfBytes(p.id);
  if (!pdf) throw new Error('The plan PDF for this project is missing.');
  const data: Record<string, string> = {};
  for (const k of projectKeys(p)) data[k] = localStorage.getItem(k) ?? '';
  const file: ProjectFile = { format: FORMAT, version: 1, exportedAt: Date.now(), project: p, pdf: toBase64(pdf), data };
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

export interface ImportPlan {
  file: ProjectFile;
  /** A project here already uses the same plan PDF: its measurements are
   *  shared by plan, so importing replaces them. */
  samePlanAs: ProjectMeta | null;
}

/** Read and check a .ptproj file (nothing is written yet). */
export async function readProjectFile(f: Blob): Promise<ImportPlan> {
  let parsed: ProjectFile;
  try {
    parsed = JSON.parse(await f.text());
  } catch {
    throw new Error('That file isn’t a PaintTakeoff project.');
  }
  if (parsed?.format !== FORMAT || !parsed.project?.fingerprint || !Array.isArray(parsed.project.pages) || typeof parsed.pdf !== 'string') {
    throw new Error('That file isn’t a PaintTakeoff project.');
  }
  if (parsed.version > 1) throw new Error('That project was saved by a newer PaintTakeoff — update the app first.');
  const samePlanAs = loadProjects().find((p) => p.fingerprint === parsed.project.fingerprint) ?? null;
  return { file: parsed, samePlanAs };
}

/** Write an imported project in as a new project (its own id). */
export async function applyProjectImport(plan: ImportPlan, newId: string): Promise<ProjectMeta> {
  const { file } = plan;
  const oldId = file.project.id;
  const names = new Set(loadProjects().map((p) => p.name));
  let name = file.project.name || 'Imported project';
  if (names.has(name)) name = `${name} (imported)`;
  const meta: ProjectMeta = { ...file.project, id: newId, name, modifiedAt: Date.now() };
  await savePdfBytes(newId, fromBase64(file.pdf));
  // All of it or none: half a backup over another project's measurements
  // would be worse than either.
  const before = new Map<string, string | null>();
  try {
    for (const [k, v] of Object.entries(file.data ?? {})) {
      if (!k.startsWith('pt:v1:') || typeof v !== 'string') continue;
      const key = k
        .split(':')
        .map((part) => (part === oldId ? newId : part))
        .join(':');
      before.set(key, localStorage.getItem(key));
      localStorage.setItem(key, v);
    }
    if (!saveProjects([meta, ...loadProjects()])) throw new Error('full');
  } catch {
    for (const key of before.keys()) localStorage.removeItem(key);
    for (const [key, v] of before) if (v !== null) localStorage.setItem(key, v);
    await deletePdfBytes(newId).catch(() => {});
    throw new Error('There isn’t enough room to open that backup. Delete old projects from Home, then try again.');
  }
  return meta;
}
