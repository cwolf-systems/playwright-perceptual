// The images the speed benchmarks compare: a smooth, deterministic picture, and a copy with part of
// it changed. Shared by bench/speed.mjs and bench/speed-ab.mjs, so that both time the same work.

/** A smooth, deterministic picture: gradients and soft bands, like a rendered page or map. */
export function scene(width, height) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = (x * 255) / width;
      data[i + 1] = 128 + 100 * Math.sin(x / 37) * Math.cos(y / 29);
      data[i + 2] = (y * 255) / height;
      data[i + 3] = 255;
    }
  }
  return { data, width, height };
}

/** A copy with a square block covering `fraction` of the image shifted visibly in colour. */
export function changed(image, fraction) {
  const data = Uint8Array.from(image.data);
  const side = Math.sqrt(fraction * image.width * image.height);
  const w = Math.min(image.width, Math.round(fraction === 1 ? image.width : side));
  const h = Math.min(image.height, Math.round(fraction === 1 ? image.height : side));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * image.width + x) * 4;
      data[i] = Math.min(255, data[i] + 40);
    }
  }
  return { data, width: image.width, height: image.height };
}
