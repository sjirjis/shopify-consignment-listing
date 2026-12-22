// Draws the furniture pictures (original artwork) and saves each as SVG and PNG. Run: npm run photos
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const out = fileURLToPath(new URL('../public/photos/', import.meta.url));
mkdirSync(out, { recursive: true });
const LINE = '#4a3426';
const r = (x, y, w, h, fill, rx = 3) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${LINE}" stroke-width="2.5"/>`;
const p = (d, fill) => `<path d="${d}" fill="${fill}" stroke="${LINE}" stroke-width="2.5" stroke-linejoin="round"/>`;
const bar = (x1, y1, x2, y2, c, w = 9) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${LINE}" stroke-width="${w + 4}" stroke-linecap="round"/><path d="M${x1} ${y1}L${x2} ${y2}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
const knob = (x, y) => `<circle cx="${x}" cy="${y}" r="5" fill="#c9a45c" stroke="${LINE}" stroke-width="2"/>`;
const pull = (x, y) => r(x - 20, y - 3, 40, 7, '#c9a45c', 3);
const leg = (x, y, lean, c, h = 372) => p(`M${x - 8} ${y}H${x + 8}L${x + lean + 4} ${h}H${x + lean - 4}Z`, c);

const D = {
  dresser: () => leg(130, 318, -14, '#6f4630') + leg(470, 318, 14, '#6f4630') + r(92, 158, 416, 164, '#8c5a3c', 8) + r(80, 148, 440, 16, '#7a4d33') +
    [0, 1].map((i) => [0, 1, 2].map((j) => r(104 + i * 198, 172 + j * 48, 194, 42, '#9d6846') + pull(201 + i * 198, 193 + j * 48)).join('')).join(''),
  nightstand: () => leg(228, 320, -6, '#a77b45') + leg(372, 320, 6, '#a77b45') + r(208, 150, 184, 176, '#c39458', 6) + r(196, 140, 208, 16, '#b38449') + r(222, 170, 156, 54, '#d2a56a') + knob(300, 197) + r(222, 240, 156, 68, '#8d6537') + r(232, 288, 80, 14, '#4d6b62') + r(236, 276, 70, 12, '#d9c7a0'),
  table: () => [132, 468].map((x) => r(x - 14, 222, 28, 150, '#c9995c', 4)).join('') + [176, 424].map((x) => r(x - 8, 222, 16, 126, '#a97d47', 2)).join('') + r(108, 214, 384, 28, '#b9884e') + r(70, 190, 460, 28, '#d6aa6c', 6) + bar(84, 204, 516, 204, '#c49758', 1),
  chair: () => bar(236, 110, 236, 372, '#b07d4b') + bar(364, 110, 364, 372, '#b07d4b') + [264, 288, 312, 336].map((x) => bar(x, 126, x, 250, '#c28f5a', 6)).join('') + r(224, 98, 152, 30, '#c28f5a', 14) + bar(236, 326, 364, 326, '#a37243', 6) + bar(258, 262, 252, 362, '#8f6239') + bar(342, 262, 348, 362, '#8f6239') + r(216, 246, 168, 26, '#c9975f', 8),
  armchair: () => leg(196, 324, -10, '#7a5236') + leg(404, 324, 10, '#7a5236') + r(196, 112, 208, 180, '#8b9265', 36) + r(150, 212, 64, 118, '#7d855a', 22) + r(386, 212, 64, 118, '#7d855a', 22) + r(206, 262, 188, 44, '#98a071', 12) + r(194, 300, 212, 32, '#7d855a', 8),
  sofa: () => leg(140, 326, -8, '#6b4a33') + leg(460, 326, 8, '#6b4a33') + r(132, 130, 164, 150, '#b0603f', 26) + r(304, 130, 164, 150, '#b0603f', 26) + r(80, 208, 66, 124, '#9c5236', 24) + r(454, 208, 66, 124, '#9c5236', 24) + r(144, 250, 154, 48, '#bd6c49', 12) + r(302, 250, 154, 48, '#bd6c49', 12) + r(132, 294, 336, 40, '#9c5236', 8),
  bookshelf: () => r(204, 56, 192, 316, '#d7b27c', 4) + r(218, 70, 164, 286, '#a98654', 2) + [140, 212, 284].map((y) => r(216, y, 168, 10, '#d7b27c', 1)).join('') + [[228, 90, 16, 50, '#4d6b62'], [246, 98, 14, 42, '#b0603f'], [262, 86, 18, 54, '#d9c7a0'], [330, 100, 40, 40, '#8b9265'], [232, 168, 56, 44, '#c9a45c'], [320, 160, 14, 52, '#59708c'], [336, 168, 16, 44, '#b0603f'], [236, 232, 14, 52, '#8b9265'], [252, 240, 18, 44, '#59708c'], [306, 250, 60, 34, '#d9c7a0'], [230, 310, 66, 46, '#8c5a3c'], [304, 310, 66, 46, '#8c5a3c']].map(([x, y, w, h, c]) => r(x, y, w, h, c, 2)).join(''),
  coffee: () => leg(132, 266, -26, '#8a5530') + leg(468, 266, 26, '#8a5530') + r(130, 300, 340, 14, '#9c6236') + r(74, 238, 452, 32, '#b57642', 14) + r(226, 222, 76, 16, '#4d6b62', 2) + r(236, 210, 58, 12, '#d9c7a0', 2),
  bench: () => leg(150, 262, -14, '#7f957f') + leg(450, 262, 14, '#7f957f') + bar(146, 330, 454, 330, '#8ea58e', 10) + r(128, 254, 344, 30, '#8ea58e') + r(106, 232, 388, 28, '#a3b7a0', 8) + bar(120, 246, 480, 246, '#8ea58e', 1),
  desk: () => bar(128, 222, 118, 372, '#7b3f2e', 14) + bar(472, 222, 482, 372, '#7b3f2e', 14) + r(108, 210, 384, 62, '#8e4b36', 4) + r(232, 222, 136, 38, '#a05a42') + knob(300, 241) + r(90, 192, 420, 20, '#a05a42', 4) + r(140, 176, 90, 16, '#d9c7a0', 2) + bar(420, 190, 420, 136, '#c9a45c', 6) + p('M392 138L404 104H436L448 138Z', '#4d6b62'),
  sideboard: () => leg(112, 318, -10, '#8a4428') + leg(488, 318, 10, '#8a4428') + r(70, 182, 460, 142, '#a9583a', 6) + r(58, 172, 484, 16, '#98492f') + r(82, 198, 128, 114, '#b66544') + r(390, 198, 128, 114, '#b66544') + knob(196, 254) + knob(404, 254) + [0, 1, 2].map((j) => r(220, 198 + j * 39, 160, 36, '#b66544') + pull(300, 216 + j * 39)).join('') + p('M130 172C110 150 122 122 140 118V104H156V118C174 122 186 150 166 172Z', '#8b9265'),
  rocker: () => `<path d="M148 346Q300 396 462 338" fill="none" stroke="${LINE}" stroke-width="18" stroke-linecap="round"/><path d="M148 346Q300 396 462 338" fill="none" stroke="#b98a58" stroke-width="13" stroke-linecap="round"/>` + bar(236, 90, 236, 364, '#b98a58') + bar(364, 90, 364, 362, '#b98a58') + [262, 287, 313, 338].map((x) => bar(x, 106, x, 256, '#c99b67', 6)).join('') + r(222, 76, 156, 30, '#c99b67', 14) + bar(204, 214, 204, 268, '#a9794a') + bar(396, 214, 396, 268, '#a9794a') + bar(236, 210, 190, 216, '#c99b67', 12) + bar(364, 210, 410, 216, '#c99b67', 12) + r(212, 258, 176, 24, '#d0a370', 8),
};

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
for (const [name, draw] of Object.entries(D)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 450" width="600" height="450"><rect width="600" height="450" fill="#eee7da"/><rect y="350" width="600" height="100" fill="#e0d5c1"/><ellipse cx="300" cy="372" rx="220" ry="12" fill="#000" opacity=".1"/>${draw()}</svg>\n`;
  writeFileSync(`${out}${name}.svg`, svg);
  await page.setContent(`<style>body{margin:0}svg{width:1200px;height:900px;display:block}</style>${svg}`);
  await page.screenshot({ path: `${out}${name}.png` });
}
await page.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(4,300px);gap:4px;background:#fff}svg{width:300px;height:225px}</style>${Object.values(D).map((d) => `<svg viewBox="0 0 600 450"><rect width="600" height="450" fill="#eee7da"/><rect y="350" width="600" height="100" fill="#e0d5c1"/>${d()}</svg>`).join('')}`);
await page.screenshot({ path: fileURLToPath(new URL('../tests/out/sheet.png', import.meta.url)), fullPage: true });
await browser.close();
writeFileSync(`${out}LICENSE.txt`, 'These furniture pictures are original drawings made for this demo (scripts/draw.mjs). No photographs or third-party artwork are used. Free to use within this portfolio demo.\n');
console.log(`Drew ${Object.keys(D).length} pictures.`);
