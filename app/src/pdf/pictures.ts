/**
 * A photo or scan of a drawing, opened like a plan: each picture becomes a
 * one-page PDF, so everything after this only ever sees PDFs.
 */
import { writePicturePdf } from './writePdf';

const EXT = /\.(jpe?g|png|webp|heic|heif)$/i;
export const isPicture = (f: File): boolean => f.type.startsWith('image/') || EXT.test(f.name);
export const isPdf = (f: File): boolean => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
/** For the file window. */
export const PLAN_FILES = 'application/pdf,.pdf,image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp,.heic,.heif';

/** The long side of the sheet, in points (17 in.), and of its picture. */
const SHEET = 1224;
const MOST_PX = 5000;

export class PictureError extends Error {}

async function pictureToPdf(file: File): Promise<File> {
  let pic: ImageBitmap;
  try {
    // Turned the way the phone was held.
    pic = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PictureError(
      /\.hei[cf]$/i.test(file.name) || /hei[cf]/.test(file.type)
        ? `${file.name} is an iPhone photo in a format this can’t open. Send it to yourself by email as a JPG, or scan the drawing to a PDF in the phone’s Notes app.`
        : `${file.name} wouldn’t open. Try another photo, or a PDF.`,
    );
  }
  const long = Math.max(pic.width, pic.height);
  const shrink = Math.min(1, MOST_PX / long);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(pic.width * shrink));
  canvas.height = Math.max(1, Math.round(pic.height * shrink));
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff'; // a see-through PNG goes on paper
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(pic, 0, 0, canvas.width, canvas.height);
  pic.close();
  const jpeg = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
  if (!jpeg) throw new PictureError(`${file.name} is too big to open. Try a smaller photo.`);
  const pt = SHEET / Math.max(canvas.width, canvas.height);
  const pdf = writePicturePdf([{ w: canvas.width * pt, h: canvas.height * pt, jpeg: new Uint8Array(await jpeg.arrayBuffer()), pxW: canvas.width, pxH: canvas.height }]);
  return new File([pdf], `${file.name.replace(EXT, '')}.pdf`, { type: 'application/pdf' });
}

/** The same files with every picture made into a PDF. */
export async function asPdfs(files: readonly File[]): Promise<File[]> {
  const out: File[] = [];
  for (const f of files) out.push(isPicture(f) && !isPdf(f) ? await pictureToPdf(f) : f);
  return out;
}
