import { PNG } from "pngjs";
// The same achromatic tile on every build keeps paper grain stable in visual tests.
export function paperTile() {
  const image = new PNG({ width: 128, height: 128 });
  let state = 4173;
  for (let i = 0; i < image.data.length; i += 4) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    // At 2.6% opacity, rounding to 16 greys changes a channel by at most
    // 0.21 before compositing rounds it. Keep the original noise pattern.
    const shade = Math.round((state >>> 24) / 17) * 17;
    image.data.set([shade, shade, shade, 255], i);
  }
  return (
    'url("data:image/png;base64,' +
    PNG.sync.write(image, { colorType: 0, filterType: 0 }).toString("base64") +
    '")'
  );
}
