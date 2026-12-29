import { DITHER_PALETTE, ditherGrid } from "./dither-pattern.js";

const drawn = new WeakSet();

export function renderDitherCovers(root = document) {
  for (const canvas of root.querySelectorAll("canvas[data-dither-cover]")) {
    if (drawn.has(canvas)) continue;
    const context = canvas.getContext("2d");
    if (!context) continue;

    const cols = canvas.width;
    const rows = canvas.height;
    const cells = ditherGrid(canvas.dataset.seed || "", cols, rows);

    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        context.fillStyle = DITHER_PALETTE[cells[y * cols + x]];
        context.fillRect(x, y, 1, 1);
      }
    }

    drawn.add(canvas);
  }
}
