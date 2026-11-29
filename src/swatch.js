const width = 320;
const height = 144;
const tau = Math.PI * 2;
const backing = [179, 155, 142];
const fraction = (value) => value - Math.floor(value);

// Reduce the original textile tile to its size in the swatch. This averages
// fine threads before bending the pattern across the folds of the sample.
function sampleTile(image, repeats) {
  const tile = document.createElement('canvas');
  tile.width = Math.max(1, Math.min(image.width, Math.ceil(width / repeats[0])));
  tile.height = Math.max(1, Math.min(image.height, Math.ceil(height / repeats[1])));
  const context = tile.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, tile.width, tile.height);
  return context.getImageData(0, 0, tile.width, tile.height);
}

export function paintSwatch(canvas, style, kind, index) {
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const frame = context.createImageData(width, height);
  const skirt = kind === 'skirt';
  const dye = style.dye ?? [42, 46, 55];
  let tile, repeats;
  if (style.map) {
    repeats = style.swatchRepeat ?? (skirt ? [2.2, 1] : [style.repeat[0] * 0.18, style.repeat[1] * 0.07]);
    tile = sampleTile(style.map.image, repeats);
  }
  const sheen = style.sheen ?? 0;
  const seed = 0.31 * index;

  for (let y = 0; y < height; y++) {
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const wave = 10.8 * u + 2.55 * v + seed + 0.85 * Math.sin(4.6 * u - 2.2 * v + seed);
      const crest = Math.cos(wave);
      const catchlight = Math.max(0, Math.cos(wave - 0.33)) ** 9;
      const recess = Math.max(0, Math.cos(wave + 1.58)) ** 3;
      const light = 0.89 + 0.115 * crest - 0.24 * recess + 0.055 * (1 - v);
      const clothX = u + 0.085 * v + 0.018 * Math.sin(wave);
      const clothY = v - 0.19 * u + 0.048 * Math.cos(wave - 0.3);
      const thread = 1.8 * Math.cos(tau * (clothX * 88 + clothY * 1.7))
        + 1.35 * Math.sin(tau * (clothY * 40 - clothX * 2.1));
      const shine = catchlight * (skirt ? 5 + 36 * sheen : 13 + 44 * sheen);

      const texel = tile
        ? 4 * (Math.floor(fraction(clothX * repeats[0]) * tile.width)
          + tile.width * Math.floor(fraction(clothY * repeats[1]) * tile.height))
        : 0;
      const hem = v + 0.075 * Math.sin(wave) - 0.17 * u;
      const stripe = skirt && index === 0 && (Math.abs(hem - 0.62) < 0.021 || Math.abs(hem - 0.73) < 0.014);
      const coverage = tile ? tile.data[texel] / 255 : 0.91 - 0.18 * sheen;
      const pixel = 4 * (y * width + x);
      for (let channel = 0; channel < 3; channel++) {
        let color = dye[channel];
        if (skirt) {
          if (tile) color = tile.data[texel + channel];
          if (stripe) color = 192;
          color += (style.fade ?? 0) * catchlight * (200 - color);
        } else {
          color = backing[channel] + coverage * (color - backing[channel]);
        }
        frame.data[pixel + channel] = color * light + thread + shine;
      }
      frame.data[pixel + 3] = 255;
    }
  }
  context.putImageData(frame, 0, 0);
}
