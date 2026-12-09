// The main colour of a page's own cover or logo, so the save view takes its
// colour from what is being saved rather than from a brand accent. Images
// served without CORS cannot be read; then the caller keeps the neutral fill.

export async function sampleColour(src: string | null | undefined, timeoutMs = 4000): Promise<string | null> {
  if (!src || typeof document === "undefined") return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    const timer = setTimeout(() => resolve(null), timeoutMs);
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.onload = () => {
      clearTimeout(timer);
      try {
        const size = 24;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        const buckets = new Map<number, { r: number; g: number; b: number; n: number; w: number }>();
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 160) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          // Plain white and black backgrounds say little about the brand.
          const plain = (max > 242 && sat < 0.08) || max < 18;
          const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
          const bucket = buckets.get(key) ?? { r: 0, g: 0, b: 0, n: 0, w: 0 };
          bucket.r += r;
          bucket.g += g;
          bucket.b += b;
          bucket.n += 1;
          bucket.w += plain ? 0.15 : 0.4 + sat;
          buckets.set(key, bucket);
        }
        let top: { r: number; g: number; b: number; n: number; w: number } | null = null;
        for (const bucket of buckets.values()) if (!top || bucket.w > top.w) top = bucket;
        if (!top) return resolve(null);
        resolve(`rgb(${Math.round(top.r / top.n)} ${Math.round(top.g / top.n)} ${Math.round(top.b / top.n)})`);
      } catch {
        resolve(null); // tainted canvas: no CORS on that image
      }
    };
    img.src = src;
  });
}
