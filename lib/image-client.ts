// Browser-side image preparation: fix phone rotation, resize, re-encode as JPEG.
// 1600px on the long edge stays inside the model's image limits, so the model
// sees exactly these pixels and its coordinates map 1:1 onto our image.
export const MAX_EDGE = 1600;

export interface Prepared {
  dataUrl: string;
  width: number;
  height: number;
}

async function draw(source: CanvasImageSource, w: number, h: number): Promise<Prepared> {
  const k = Math.min(1, MAX_EDGE / Math.max(w, h));
  const width = Math.round(w * k), height = Math.round(h * k);
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Canvas not available");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return { dataUrl: c.toDataURL("image/jpeg", 0.86), width, height };
}

export async function prepareFile(file: File): Promise<Prepared> {
  if (!file.type.startsWith("image/")) throw new Error("Please choose a photo (JPEG, PNG or HEIC from your camera).");
  if (file.size > 25 * 1024 * 1024) throw new Error("That photo is over 25 MB. Please use a smaller one.");
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This browser couldn't open that photo. Try a JPEG or PNG.");
  }
  if (bmp.width < 200 || bmp.height < 200) throw new Error("That photo is too small. Get a little closer to the panel.");
  const out = await draw(bmp, bmp.width, bmp.height);
  bmp.close();
  return out;
}

export async function prepareUrl(url: string, w: number, h: number): Promise<Prepared> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return draw(img, w, h);
}
