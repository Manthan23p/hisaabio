// Source of truth for the Hisaabio logo. `npm run icons` renders every icon from this.
// Concept: a wallet holding a ₹ coin that is split in two — shared money, split fairly.

/** The glyph, drawn on a 512×512 canvas. */
export const glyph = `
  <defs>
    <linearGradient id="coin" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fde68a"/>
      <stop offset="0.55" stop-color="#fbbf24"/>
      <stop offset="1" stop-color="#f59e0b"/>
    </linearGradient>
    <linearGradient id="wallet" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#e0e7ff"/>
    </linearGradient>
    <clipPath id="coinL"><polygon points="0,0 268,0 236,512 0,512"/></clipPath>
    <clipPath id="coinR"><polygon points="268,0 512,0 512,512 236,512"/></clipPath>
    <g id="coinShape">
      <circle cx="256" cy="196" r="100" fill="url(#coin)"/>
      <circle cx="256" cy="196" r="78" fill="none" stroke="#b45309" stroke-opacity="0.35" stroke-width="8"/>
      <path d="M222 146 H292 M222 172 H292 M222 146 H244 C286 146 286 200 244 200 H226 L284 250"
        fill="none" stroke="#92400e" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
  </defs>
  <g clip-path="url(#coinL)" transform="translate(-9 6)"><use href="#coinShape"/></g>
  <g clip-path="url(#coinR)" transform="translate(9 -6)"><use href="#coinShape"/></g>
  <rect x="78" y="250" width="356" height="190" rx="52" fill="url(#wallet)"/>
  <path d="M78 302 H434" stroke="#c7d2fe" stroke-width="10"/>
  <rect x="318" y="318" width="132" height="76" rx="38" fill="#4f46e5"/>
  <circle cx="356" cy="356" r="15" fill="#ffffff"/>
`;

const bgDefs = `
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#6366f1"/>
    <stop offset="1" stop-color="#4338ca"/>
  </linearGradient>
  <radialGradient id="shine" cx="0.22" cy="0.12" r="0.8">
    <stop offset="0" stop-color="#ffffff" stop-opacity="0.28"/>
    <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
  </radialGradient>`;

/** Rounded-square app icon (favicon, "any" purpose icons, in-app logo). */
export function logoSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>${bgDefs}</defs>
  <rect width="512" height="512" rx="116" fill="url(#bg)"/>
  <rect width="512" height="512" rx="116" fill="url(#shine)"/>
  <g transform="translate(256 262) scale(0.86) translate(-256 -262)">${glyph}</g>
</svg>`;
}

/** Full-bleed maskable icon: glyph kept inside the 80% safe zone. */
export function maskableSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>${bgDefs}</defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <rect width="512" height="512" fill="url(#shine)"/>
  <g transform="translate(256 262) scale(0.62) translate(-256 -262)">${glyph}</g>
</svg>`;
}

/** Apple touch icon: opaque full square (iOS rounds it itself). */
export function appleSvg() {
  return maskableSvg().replace('scale(0.62)', 'scale(0.74)');
}
