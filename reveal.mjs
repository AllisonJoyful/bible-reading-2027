import { DAYS } from './plan.mjs';

// Fifteen rows of 24 or 25 cells cover the canvas with no gaps.
// Use the same dispersed order on every device, independent of reading order.
export const pieces = [];
for (let row = 0; row < 15; row++) {
  const columns = row % 3 === 1 ? 25 : 24;
  for (let col = 0; col < columns; col++) {
    const x = Math.round(col * 1440 / columns);
    pieces.push([x, row * 64, Math.round((col + 1) * 1440 / columns) - x, 64]);
  }
}
let seed = 2027;
for (let i = pieces.length - 1; i > 0; i--) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const j = seed % (i + 1);
  [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
}

let archive;
async function loadArchive() {
  const response = await fetch(new URL('./completion_image_2027.bin', import.meta.url));
  if (!response.ok) throw new Error('Missing image data');
  const bytes = await response.arrayBuffer();
  const view = new DataView(bytes);
  const tiles = [];
  let offset = 0;
  for (let i = 0; i < DAYS; i++) {
    const length = view.getUint32(offset);
    offset += 4;
    tiles.push(new Blob([bytes.slice(offset, offset + length)], { type: 'image/webp' }));
    offset += length;
  }
  if (offset !== bytes.byteLength) throw new Error('Incomplete image data');
  return tiles;
}

let revision = 0;
let painted = 0;
export async function drawProgress(canvas, count) {
  const run = ++revision;
  const ctx = canvas.getContext('2d');
  if (count < painted || !count) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    painted = 0;
  }
  if (!count || count === painted) return;
  archive ??= loadArchive().catch(error => { archive = undefined; throw error; });
  const tiles = await archive;
  while (run === revision && painted < count) {
    const tile = await createImageBitmap(tiles[painted]);
    if (run === revision) ctx.drawImage(tile, ...pieces[painted++]);
    tile.close();
  }
}
