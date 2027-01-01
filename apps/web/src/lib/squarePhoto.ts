import { colors } from '@/theme/tokens';

/** The side a profile photo is kept at: sharp at the largest circle the app draws. */
const SIDE = 512;

/**
 * A picked photo as a square JPEG, cut from its middle. Drawing it again also leaves behind what a
 * camera writes into the file, the place it was taken among it. Throws for a file that isn't a
 * picture the browser can read.
 */
export async function squarePhoto(file: File): Promise<Blob> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const from = Math.min(image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = SIDE;
  canvas.height = SIDE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no canvas');
  // JPEG has no see-through: a transparent logo sits on white rather than black.
  context.fillStyle = colors.surfaceCard;
  context.fillRect(0, 0, SIDE, SIDE);
  context.drawImage(
    image,
    (image.width - from) / 2,
    (image.height - from) / 2,
    from,
    from,
    0,
    0,
    SIDE,
    SIDE,
  );
  image.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('no image'))),
      'image/jpeg',
      0.9,
    ),
  );
}
