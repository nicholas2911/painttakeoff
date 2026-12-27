import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { allPages, filesOf, locate, type PlanFile } from './planFiles';
import { loadPdfBytes, type ProjectMeta } from './projectStore';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** A project's pages by number, whichever of its PDFs they are in. */
export interface PlanDoc {
  getPage(n: number): Promise<PDFPageProxy>;
}

export interface LoadedPlan {
  doc: PlanDoc;
  /** Stable id used to key persisted per-page state (scale calibration). */
  fingerprint: string;
  name: string;
  /** Its PDFs, and every page number in them, in order. */
  files: PlanFile[];
  pages: number[];
}

/** One PDF read into memory. */
export interface OpenPdf {
  doc: PDFDocumentProxy;
  fingerprint: string;
  name: string;
}

export async function openPdf(name: string, data: ArrayBuffer): Promise<OpenPdf> {
  const size = data.byteLength; // the bytes go to the reader, and leave here
  const doc = await pdfjs.getDocument({ data }).promise;
  const fingerprints = (doc as { fingerprints?: string[] | null }).fingerprints;
  return { doc, name, fingerprint: fingerprints?.[0] || `${name}:${size}` };
}

export async function openPdfFile(file: File): Promise<OpenPdf> {
  return openPdf(file.name, await file.arrayBuffer());
}

/** Several PDFs read as one plan. Each is opened the first time one of its
 *  pages is asked for, so a project opens as fast as its first PDF does. */
class JoinedDoc implements PlanDoc {
  private open: Map<string, Promise<PDFDocumentProxy>>;
  private closed = false;

  constructor(
    private files: PlanFile[],
    already?: Map<string, Promise<PDFDocumentProxy>>,
  ) {
    this.open = already ?? new Map();
  }

  async getPage(n: number): Promise<PDFPageProxy> {
    const at = locate(this.files, n);
    if (!at) throw new Error(`There is no page ${n}`);
    return (await this.part(at.file.key)).getPage(at.at);
  }

  private part(key: string): Promise<PDFDocumentProxy> {
    let doc = this.open.get(key);
    if (!doc) {
      if (this.closed) return Promise.reject(new Error('The plan is closed'));
      doc = loadPdfBytes(key).then(async (bytes) => {
        if (!bytes) throw new Error('PDF bytes missing');
        const got = (await openPdf('', bytes)).doc;
        if (this.closed) {
          void got.destroy();
          throw new Error('The plan is closed');
        }
        return got;
      });
      this.open.set(key, doc);
      doc.catch(() => this.open.delete(key)); // so asking again tries again
    }
    return doc;
  }

  /** Hand the open PDFs on to a changed copy of this plan. */
  release(): Map<string, Promise<PDFDocumentProxy>> {
    const open = this.open;
    this.open = new Map();
    this.closed = true;
    return open;
  }

  async destroy(): Promise<void> {
    await Promise.all([...this.release().values()].map((d) => d.then((x) => x.destroy()).catch(() => {})));
  }
}

/** PDFs just picked, as one plan. */
export function planFrom(name: string, fingerprint: string, parts: { file: PlanFile; pdf: OpenPdf }[]): LoadedPlan {
  const files = parts.map((p) => p.file);
  return { doc: new JoinedDoc(files, new Map(parts.map((p) => [p.file.key, Promise.resolve(p.pdf.doc)]))), fingerprint, name, files, pages: allPages(files) };
}

/** A saved project's plan. Checks that its first sheet opens. */
export async function loadProjectPlan(project: ProjectMeta): Promise<LoadedPlan> {
  const files = filesOf(project);
  const doc = new JoinedDoc(files);
  const pages = allPages(files);
  await doc.getPage((project.pages[0] ?? pages[0] - 1) + 1);
  return { doc, fingerprint: project.fingerprint, name: project.name, files, pages };
}

/** The same plan after its PDFs changed. What is already open stays open;
 *  the plan passed in is finished with. */
export function changedPlan(plan: LoadedPlan, project: ProjectMeta, opened: { key: string; pdf: OpenPdf }[]): LoadedPlan {
  const files = filesOf(project);
  const open = (plan.doc as JoinedDoc).release();
  for (const o of opened) open.set(o.key, Promise.resolve(o.pdf.doc));
  for (const [key, doc] of open) {
    if (files.some((f) => f.key === key)) continue;
    open.delete(key);
    void doc.then((d) => d.destroy()).catch(() => {});
  }
  return { doc: new JoinedDoc(files, open), fingerprint: project.fingerprint, name: project.name, files, pages: allPages(files) };
}

/** A small picture of a page. */
export async function drawSmall(doc: PlanDoc, n: number, width: number): Promise<string | null> {
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale: 1 });
  const c = document.createElement('canvas');
  c.width = width;
  c.height = Math.max(1, Math.round((vp.height * width) / vp.width));
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale: width / vp.width }), background: '#ffffff' }).promise;
  return c.toDataURL('image/jpeg', 0.7);
}

/** In plain words, why a plan wouldn't open. */
export function whyNotOpened(err: unknown): string {
  const name = (err as Error | null)?.name;
  if (name === 'PasswordException') return 'That PDF is locked with a password. Ask for an unlocked copy, or print it to a new PDF from your PDF reader.';
  if (name === 'InvalidPDFException') return 'That file is damaged, or didn’t download all the way. Get it again and try once more.';
  return 'That file wouldn’t open. Make sure it’s a PDF and try again.';
}

export async function destroyPlan(plan: LoadedPlan): Promise<void> {
  await (plan.doc as JoinedDoc).destroy();
}
