// Contrast models shared by the page and the worker.
// - WCAG 2.2 relative luminance & contrast ratio
// - APCA-W3 0.1.9 (SAPC-8, constants 0.0.98G-4g)

/* ---------------------------------------------------------------- WCAG 2.2 */

// sRGB 8-bit channel -> linear value (piecewise sRGB transfer, 0.04045 threshold)
export const WCAG_LUT = Float64Array.from({ length: 256 }, (_, i) => {
  const s = i / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
});

export function wcagLuminance([r, g, b]) {
  return 0.2126 * WCAG_LUT[r] + 0.7152 * WCAG_LUT[g] + 0.0722 * WCAG_LUT[b];
}

export function wcagRatio(l1, l2) {
  return l1 > l2 ? (l1 + 0.05) / (l2 + 0.05) : (l2 + 0.05) / (l1 + 0.05);
}

export const WCAG_LEVELS = [
  { key: 'AAA', min: 7, label: 'AAA (≥ 7:1)', color: '#1a7f37' },
  { key: 'AA', min: 4.5, label: 'AA (≥ 4.5:1)', color: '#f2c12e' },
  { key: 'AA Large', min: 3, label: 'AA large text only (≥ 3:1)', color: '#ff6700' },
  { key: 'Fail', min: 0, label: 'Fail (< 3:1)', color: '#b3261e' },
];

export function wcagLevelIndex(ratio) {
  for (let i = 0; i < WCAG_LEVELS.length; i++) if (ratio >= WCAG_LEVELS[i].min) return i;
  return WCAG_LEVELS.length - 1;
}

/* ------------------------------------------------- APCA-W3 0.1.9 (0.0.98G-4g) */

export const APCA = {
  version: 'APCA-W3 0.1.9 (0.0.98G-4g)',
  mainTRC: 2.4,
  sRco: 0.2126729, sGco: 0.7151522, sBco: 0.0721750,
  normBG: 0.56, normTXT: 0.57, revTXT: 0.62, revBG: 0.65,
  blkThrs: 0.022, blkClmp: 1.414,
  scaleBoW: 1.14, scaleWoB: 1.14,
  loBoWoffset: 0.027, loWoBoffset: 0.027,
  deltaYmin: 0.0005, loClip: 0.1,
};

// APCA uses a simple 2.4 power curve, not the piecewise sRGB one.
export const APCA_LUT = Float64Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, APCA.mainTRC));

export function apcaY([r, g, b]) {
  return APCA.sRco * APCA_LUT[r] + APCA.sGco * APCA_LUT[g] + APCA.sBco * APCA_LUT[b];
}

function softClamp(y) {
  return y > APCA.blkThrs ? y : y + Math.pow(APCA.blkThrs - y, APCA.blkClmp);
}

// Signed Lc. Polarity matters: text first, background second.
// Positive = dark text on light background, negative = light text on dark background.
export function apcaContrast(txtY, bgY) {
  txtY = softClamp(txtY);
  bgY = softClamp(bgY);
  if (Math.abs(bgY - txtY) < APCA.deltaYmin) return 0;
  if (bgY > txtY) {
    const sapc = (Math.pow(bgY, APCA.normBG) - Math.pow(txtY, APCA.normTXT)) * APCA.scaleBoW;
    return sapc < APCA.loClip ? 0 : (sapc - APCA.loBoWoffset) * 100;
  }
  const sapc = (Math.pow(bgY, APCA.revBG) - Math.pow(txtY, APCA.revTXT)) * APCA.scaleWoB;
  return sapc > -APCA.loClip ? 0 : (sapc + APCA.loWoBoffset) * 100;
}

// Simplified "Bronze" conformance levels, on |Lc|.
export const APCA_LEVELS = [
  { key: 'Lc 90', min: 90, label: 'Lc 90+ preferred for body text', color: '#1a7f37' },
  { key: 'Lc 75', min: 75, label: 'Lc 75+ minimum for body text', color: '#7bc043' },
  { key: 'Lc 60', min: 60, label: 'Lc 60+ other content text', color: '#f2c12e' },
  { key: 'Lc 45', min: 45, label: 'Lc 45+ large / heading text', color: '#ff6700' },
  { key: 'Lc 30', min: 30, label: 'Lc 30+ spot text (placeholder, disabled)', color: '#d0451b' },
  { key: 'Lc 15', min: 15, label: 'Lc 15+ non-text only', color: '#b3261e' },
  { key: 'Fail', min: 0, label: 'Below Lc 15', color: '#5c1010' },
];

export function apcaLevelIndex(lc) {
  lc = Math.abs(lc);
  for (let i = 0; i < APCA_LEVELS.length; i++) if (lc >= APCA_LEVELS[i].min) return i;
  return APCA_LEVELS.length - 1;
}

/* ------------------------------------------------------------ Tipping point */

// Only the darkest and the lightest foreground can ever be the best choice
// (both models are monotonic in the luminance distance). Returns the background
// luminance where both give the same contrast.
export function wcagTipping(lDark, lLight) {
  const l = Math.sqrt((lDark + 0.05) * (lLight + 0.05)) - 0.05;
  return { l, ratio: (l + 0.05) / (lDark + 0.05) };
}

export function apcaTipping(yDark, yLight) {
  // |Lc(dark text)| - |Lc(light text)| is increasing in the background Y: bisection.
  let lo = Math.min(yDark, yLight), hi = Math.max(yDark, yLight);
  const f = (y) => Math.abs(apcaContrast(yDark, y)) - Math.abs(apcaContrast(yLight, y));
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) hi = mid; else lo = mid;
  }
  const y = (lo + hi) / 2;
  return { y, lc: Math.abs(apcaContrast(yLight, y)) };
}

/* ----------------------------------------------------------------- Helpers */

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]) {
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}
