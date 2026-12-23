/** Shrinks a cover to a small JPEG kept in storage, so covers show offline and never load from the sites. */

export const THUMBNAIL_WIDTH = 120;
const MAX_HEIGHT = 200;

export async function thumbnail(image: Blob): Promise<string> {
  const bitmap = await createImageBitmap(image);
  try {
    const scale = Math.min(THUMBNAIL_WIDTH / bitmap.width, MAX_HEIGHT / bitmap.height, 1);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No 2D canvas");
    context.drawImage(bitmap, 0, 0, width, height);
    const jpeg = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.82 });
    return `data:image/jpeg;base64,${toBase64(new Uint8Array(await jpeg.arrayBuffer()))}`;
  } finally {
    bitmap.close();
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}
