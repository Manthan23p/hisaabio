// Renders the Hisaabio logo into every icon the app and PWA manifest need.
// Usage: npm run icons
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';
import { appleSvg, logoSvg, maskableSvg } from './logo.mjs';

const pub = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const png = (svg, size, file) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png({ compressionLevel: 9 }).toFile(path.join(pub, file));

await writeFile(path.join(pub, 'logo.svg'), logoSvg());
await writeFile(path.join(pub, 'favicon.svg'), logoSvg());
await Promise.all([
  png(logoSvg(), 192, 'pwa-192.png'),
  png(logoSvg(), 512, 'pwa-512.png'),
  png(maskableSvg(), 512, 'pwa-maskable-512.png'),
  png(appleSvg(), 180, 'apple-touch-icon.png'),
  png(logoSvg(), 32, 'favicon-32.png'),
  png(logoSvg(), 1024, 'logo-1024.png'),
]);
console.log('Icons written to public/');
