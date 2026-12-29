/**
 * Making a project and changing the PDFs in it. Each change is all or
 * nothing: the new PDFs are saved first, then the project list, and only
 * then is anything old let go. Stopped part-way, the project is as it was.
 */
import { allPages, applySwap, filesOf, inOrder, keysOf, locate, nextFreePage, toRuns, type PlanFile, type SwapPlan } from './planFiles';
import type { OpenPdf } from './pdfDocument';
import { deletePageData, deletePdfBytes, deleteThumb, loadProjects, newId, ownRows, savePdfBytes, saveProjects, type ProjectMeta } from './projectStore';

/** A PDF just picked: the file, and it opened. */
export interface Picked {
  file: File;
  pdf: OpenPdf;
}

const FULL = 'There isn’t enough room to save that. Delete old projects from Home, then try again.';

/** Straight from the file (quick), or from memory if it has since moved. */
async function bytesOf(p: Picked): Promise<ArrayBuffer> {
  try {
    return await p.file.arrayBuffer();
  } catch {
    return (await p.pdf.doc.getData()).slice().buffer as ArrayBuffer;
  }
}

async function saveAll(items: { key: string; picked: Picked }[]): Promise<() => Promise<void>> {
  const undo = async () => {
    for (const { key } of items) await deletePdfBytes(key).catch(() => {});
  };
  try {
    for (const { key, picked } of items) await savePdfBytes(key, await bytesOf(picked));
  } catch {
    await undo();
    throw new Error(FULL);
  }
  return undo;
}

/** Number new PDFs from `next` on. */
export function numberFiles(id: string, picked: Picked[], next: number, first: boolean): { files: PlanFile[]; next: number } {
  const files = picked.map((p, i): PlanFile => {
    const count = p.pdf.doc.numPages;
    const f: PlanFile = { key: first && i === 0 ? id : `${id}:${newId()}`, name: p.file.name, runs: [[next, 1, count]] };
    next += count;
    return f;
  });
  return { files, next };
}

/** One PDF nobody else uses keeps its own mark; otherwise the project gets
 *  one, so its measurements are never shared. */
export function markFor(picked: Picked[]): string {
  const own = picked[0].pdf.fingerprint;
  return picked.length === 1 && !loadProjects().some((p) => p.fingerprint === own) ? own : `p-${newId()}`;
}

export async function createProject(project: ProjectMeta, picked: Picked[]): Promise<void> {
  const undo = await saveAll(filesOf(project).map((f, i) => ({ key: f.key, picked: picked[i] })));
  if (saveProjects([...loadProjects(), project])) return;
  await undo();
  throw new Error(FULL);
}

async function change(project: ProjectMeta, now: { files: PlanFile[]; pages: number[]; nextPage: number }, added: { key: string; picked: Picked }[], gone: number[]): Promise<ProjectMeta> {
  const undo = await saveAll(added);
  let rows: ReturnType<typeof ownRows>;
  try {
    rows = ownRows(project);
  } catch {
    await undo();
    throw new Error(FULL);
  }
  const updated: ProjectMeta = {
    ...project,
    files: now.files,
    nextPage: now.nextPage,
    pages: inOrder(now.files, now.pages),
    numPages: allPages(now.files).length,
    fingerprint: rows.fingerprint,
    modifiedAt: Date.now(),
  };
  if (!saveProjects(loadProjects().map((p) => (p.id === project.id ? updated : p)))) {
    rows.undo();
    await undo();
    throw new Error(FULL);
  }
  rows.dropOld();
  deletePageData(rows.fingerprint, gone);
  const kept = keysOf(updated);
  for (const key of keysOf(project)) if (!kept.includes(key)) await deletePdfBytes(key).catch(() => {});
  // The card shows the first page: draw it again if that is another one now.
  const cover = (p: ProjectMeta) => {
    const at = locate(filesOf(p), (p.pages[0] ?? 0) + 1);
    return at && `${at.file.key} ${at.at}`;
  };
  if (cover(project) !== cover(updated)) await deleteThumb(project.id).catch(() => {});
  return updated;
}

/** Add PDFs, showing `pages` of them (0-based project pages). */
export function addPdfs(project: ProjectMeta, picked: Picked[], files: PlanFile[], pages: number[]): Promise<ProjectMeta> {
  const all = [...filesOf(project), ...files];
  return change(
    project,
    { files: all, pages: [...project.pages, ...pages], nextPage: nextFreePage({ ...project, files: all }) },
    files.map((f, i) => ({ key: f.key, picked: picked[i] })),
    [],
  );
}

/** Put a newer version of one PDF in its place. The old one is kept, to show
 *  what changed; the one before that is let go. */
export async function swapPdf(project: ProjectMeta, oldKey: string, picked: Picked, plan: SwapPlan): Promise<{ project: ProjectMeta; key: string }> {
  const key = `${project.id}:${newId()}`;
  const now = applySwap(filesOf(project), oldKey, { key, name: picked.file.name }, plan, nextFreePage(project));
  const old = filesOf(project).find((f) => f.key === oldKey)!;
  const both = plan.takes.flatMap((page): [number, number][] => (page === null ? [] : [[page, locate([old], page)!.at]]));
  const files = now.files.map((f): PlanFile => {
    if (f.key === key) return both.length ? { ...f, was: { key: oldKey, name: old.name, runs: toRuns(both) } } : f;
    if (f.key !== oldKey) return f;
    const { was: _older, ...rest } = f;
    return rest;
  });
  const updated = await change(project, { files, pages: [...project.pages, ...now.added.map((n) => n - 1)], nextPage: now.nextPage }, [{ key, picked }], []);
  return { project: updated, key };
}

/** Take a PDF out, with everything measured on it. */
export function removePdf(project: ProjectMeta, key: string): Promise<ProjectMeta> {
  const files = filesOf(project);
  const gone = files.find((f) => f.key === key);
  const left = files.filter((f) => f.key !== key);
  if (!gone || !left.length) return Promise.reject(new Error('A project needs at least one PDF.'));
  const pages = allPages(left);
  const kept = project.pages.filter((i) => pages.includes(i + 1));
  return change(project, { files: left, pages: kept.length ? kept : pages.map((n) => n - 1), nextPage: nextFreePage(project) }, [], allPages([gone]));
}
