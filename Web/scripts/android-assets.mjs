// Renders the Hisaabio logo into the Android app's launcher icons and splash screens.
// Usage: npm run android:assets   (after `npx cap add android`)
import { readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';
import { glyph, logoSvg, maskableSvg } from './logo.mjs';

const res = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'Android', 'app', 'src', 'main', 'res');
if (!existsSync(res)) throw new Error('../Android not found.');

const render = (svg, w, h, file) => sharp(Buffer.from(svg), { density: 300 }).resize(w, h).png({ compressionLevel: 9 }).toFile(file);

// Adaptive icon foreground: glyph only, on transparent, inside the 66/108 safe zone.
const foregroundSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <g transform="translate(256 262) scale(0.58) translate(-256 -262)">${glyph}</g></svg>`;
// Adaptive icon background: brand gradient, full bleed.
const backgroundSvg = maskableSvg().replace(/<g transform[\s\S]*<\/g>/, '');
// Round legacy icon.
const roundSvg = maskableSvg().replace('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><clipPath id="c"><circle cx="256" cy="256" r="256"/></clipPath><g clip-path="url(#c)">').replace(/<\/svg>$/, '</g></svg>');

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const jobs = [];
for (const [d, k] of Object.entries(densities)) {
  const dir = path.join(res, `mipmap-${d}`);
  jobs.push(render(logoSvg(), 48 * k, 48 * k, path.join(dir, 'ic_launcher.png')));
  jobs.push(render(roundSvg, 48 * k, 48 * k, path.join(dir, 'ic_launcher_round.png')));
  jobs.push(render(foregroundSvg, 108 * k, 108 * k, path.join(dir, 'ic_launcher_foreground.png')));
  jobs.push(render(backgroundSvg, 108 * k, 108 * k, path.join(dir, 'ic_launcher_background.png')));
}

// Adaptive icon definitions use the gradient background image.
const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
    <monochrome android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
jobs.push(writeFile(path.join(res, 'mipmap-anydpi-v26', 'ic_launcher.xml'), adaptive));
jobs.push(writeFile(path.join(res, 'mipmap-anydpi-v26', 'ic_launcher_round.xml'), adaptive));
jobs.push(writeFile(path.join(res, 'values', 'ic_launcher_background.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#4F46E5</color>\n</resources>\n`));

// Splash screens: keep each existing image's size, draw the logo centred on the launch-animation background.
for (const dir of (await readdir(res)).filter((d) => d.startsWith('drawable'))) {
  const file = path.join(res, dir, 'splash.png');
  if (!existsSync(file)) continue;
  const { width = 480, height = 800 } = await sharp(file).metadata();
  const size = Math.round(Math.min(width, height) * 0.32);
  const logo = await sharp(Buffer.from(logoSvg()), { density: 300 }).resize(size, size).png().toBuffer();
  const buf = await sharp({ create: { width, height, channels: 4, background: '#1b1846' } })
    .composite([{ input: logo, gravity: 'center' }])
    .png({ compressionLevel: 9 })
    .toBuffer();
  jobs.push(writeFile(file, buf));
}

await Promise.all(jobs);
console.log('Android icons and splash screens written.');
