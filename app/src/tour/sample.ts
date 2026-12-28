/**
 * The house the tutorial opens when no plan is: a drawing of our own, so
 * people can try every button before they have a plan ready.
 */
import pdfUrl from './sample-house.pdf?url';

const KEY = 'pt:v1:sample-project';

export const SAMPLE_NAME = 'Sample house';

export async function sampleFile(): Promise<File> {
  const got = await fetch(pdfUrl);
  if (!got.ok) throw new Error('Couldn’t open the sample house. Try again.');
  return new File([await got.arrayBuffer()], `${SAMPLE_NAME}.pdf`, { type: 'application/pdf' });
}

/** The project it was opened as, to go back to. */
export function sampleProject(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
export function rememberSample(id: string): void {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* a second copy next time */
  }
}
