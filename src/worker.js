// Computes, for every background of the RGB grid, the best foreground under
// WCAG 2.2 and under APCA, plus the statistics shown in the report panel.
// Runs off the main thread so the page stays responsive, even for 16.7M colours.

import {
  WCAG_LUT, APCA_LUT, APCA, WCAG_LEVELS, APCA_LEVELS,
  wcagLuminance, apcaY, wcagLevelIndex, apcaLevelIndex,
} from './contrast.js';

// Packed result per background (Uint16), decoded in script.js:
//   bits 0-3  : WCAG best foreground index
//   bits 4-6  : WCAG level index
//   bits 8-11 : APCA best foreground index
//   bits 12-14: APCA level index

// Index of the extreme foreground: first one in list order with the min (or max) value.
function extreme(values, pickMax) {
  let best = 0;
  for (let i = 1; i < values.length; i++) {
    if (pickMax ? values[i] > values[best] : values[i] < values[best]) best = i;
  }
  return best;
}

// Both models depend on the background through a single scalar: the WCAG relative
// luminance L, or the APCA luminance Y. So [0, 1] splits into a few intervals in
// which the best foreground and the level are constant. We locate their bounds once
// (sampling + bisection on the exact formulas), then classify each background with a
// binary search: no Math.pow per colour. Values very close to a bound are computed
// exactly, so the result is identical to a brute-force evaluation.
const EPS = 1e-9;

function buildClassifier(exact) {
  const SAMPLES = 4096;
  const key = (x) => { const c = exact(x); return c.best | (c.level << 4); };
  const bounds = [];
  let prevX = 0, prevK = key(0);
  for (let s = 1; s <= SAMPLES; s++) {
    const x = s / SAMPLES, k = key(x);
    if (k !== prevK) {
      let lo = prevX, hi = x;
      for (let it = 0; it < 64; it++) {
        const mid = (lo + hi) / 2;
        if (key(mid) === prevK) lo = mid; else hi = mid;
      }
      bounds.push(hi);
    }
    prevX = x; prevK = k;
  }
  const edges = [0, ...bounds, 1];
  const codes = edges.slice(1).map((e, k) => key((edges[k] + e) / 2));
  return { bounds, codes, exact };
}

// Region index of x (number of bounds <= x), or -1 when x is too close to a bound.
function regionOf(bounds, x) {
  let lo = 0, hi = bounds.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (bounds[mid] <= x) lo = mid + 1; else hi = mid;
  }
  if ((lo > 0 && x - bounds[lo - 1] < EPS) || (lo < bounds.length && bounds[lo] - x < EPS)) return -1;
  return lo;
}

function compute({ step, foregrounds }) {
  const t0 = performance.now();
  const levels = [];
  for (let v = 0; v < 256; v += step) levels.push(v);
  const n = levels.length;
  const total = n * n * n;
  const codes = new Uint16Array(total);

  // Only the darkest and the lightest foreground can win (see docs/tipping-point.md),
  // so each background is compared with two candidates instead of all of them.
  const fgL = foregrounds.map(wcagLuminance);
  const fgY = foregrounds.map(apcaY);
  const wD = extreme(fgL, false), wL = extreme(fgL, true);
  const aD = extreme(fgY, false), aL = extreme(fgY, true);
  const ldk = fgL[wD] + 0.05, llt = fgL[wL] + 0.05;

  const wcagExact = (L) => {
    const l = L + 0.05;
    const cD = l > ldk ? l / ldk : ldk / l;
    const cL = l > llt ? l / llt : llt / l;
    // Ties keep the first foreground in list order (same rule as the Python script).
    const best = cD > cL || (cD === cL && wD < wL) ? wD : wL;
    const value = best === wD ? cD : cL;
    return { best, value, level: wcagLevelIndex(value) };
  };

  const clamp = (y) => (y > APCA.blkThrs ? y : y + Math.pow(APCA.blkThrs - y, APCA.blkClmp));
  const tD = clamp(fgY[aD]), tL = clamp(fgY[aL]);
  const lcOf = (t, bg) => {
    if (Math.abs(bg - t) < APCA.deltaYmin) return 0;
    if (bg > t) {
      const s = (Math.pow(bg, APCA.normBG) - Math.pow(t, APCA.normTXT)) * APCA.scaleBoW;
      return s < APCA.loClip ? 0 : (s - APCA.loBoWoffset) * 100;
    }
    const s = (Math.pow(bg, APCA.revBG) - Math.pow(t, APCA.revTXT)) * APCA.scaleWoB;
    return s > -APCA.loClip ? 0 : -(s + APCA.loWoBoffset) * 100; // magnitude
  };
  const apcaExact = (Y) => {
    const bg = clamp(Y);
    const lD = lcOf(tD, bg), lL = lcOf(tL, bg);
    const best = lD > lL || (lD === lL && aD < aL) ? aD : aL;
    const value = best === aD ? lD : lL;
    return { best, value, level: apcaLevelIndex(value) };
  };

  const W = buildClassifier(wcagExact), A = buildClassifier(apcaExact);
  const wRegions = W.codes.length, aRegions = A.codes.length;
  const wCount = new Float64Array(wRegions), aCount = new Float64Array(aRegions);
  const wExactCodes = [], aExactCodes = [];
  // Extreme luminances seen in each region: the contrast is monotonic inside a region,
  // so min / max contrast are reached at these points.
  const wLo = new Float64Array(wRegions).fill(Infinity), wHi = new Float64Array(wRegions).fill(-Infinity);
  const aLo = new Float64Array(aRegions).fill(Infinity), aHi = new Float64Array(aRegions).fill(-Infinity);
  let wMin = Infinity, wMax = -Infinity, aMin = Infinity, aMax = -Infinity, same = 0;

  const wR = levels.map((v) => 0.2126 * WCAG_LUT[v]), wG = levels.map((v) => 0.7152 * WCAG_LUT[v]), wB = levels.map((v) => 0.0722 * WCAG_LUT[v]);
  const aR = levels.map((v) => APCA.sRco * APCA_LUT[v]), aG = levels.map((v) => APCA.sGco * APCA_LUT[v]), aB = levels.map((v) => APCA.sBco * APCA_LUT[v]);
  const wB0 = W.bounds, aB0 = A.bounds, wCodes = W.codes, aCodes = A.codes;

  let i = 0;
  for (let r = 0; r < n; r++) {
    for (let g = 0; g < n; g++) {
      const wrg = wR[r] + wG[g], arg = aR[r] + aG[g];
      for (let b = 0; b < n; b++, i++) {
        const L = wrg + wB[b], Y = arg + aB[b];
        let wk = regionOf(wB0, L), ak = regionOf(aB0, Y), wc, ac;
        if (wk >= 0) {
          wc = wCodes[wk];
          if (L < wLo[wk]) wLo[wk] = L;
          if (L > wHi[wk]) wHi[wk] = L;
          wCount[wk]++;
        } else {
          const c = wcagExact(L);
          wc = c.best | (c.level << 4);
          if (c.value < wMin) wMin = c.value;
          if (c.value > wMax) wMax = c.value;
          wExactCodes.push(wc);
        }
        if (ak >= 0) {
          ac = aCodes[ak];
          if (Y < aLo[ak]) aLo[ak] = Y;
          if (Y > aHi[ak]) aHi[ak] = Y;
          aCount[ak]++;
        } else {
          const c = apcaExact(Y);
          ac = c.best | (c.level << 4);
          if (c.value < aMin) aMin = c.value;
          if (c.value > aMax) aMax = c.value;
          aExactCodes.push(ac);
        }
        codes[i] = wc | (ac << 8);
        if ((wc & 15) === (ac & 15)) same++;
      }
    }
    if (n >= 128 && (r & 15) === 15) self.postMessage({ type: 'progress', value: (r + 1) / n });
  }

  // Aggregate the statistics from the region counts.
  const wLevelCount = new Array(WCAG_LEVELS.length).fill(0);
  const aLevelCount = new Array(APCA_LEVELS.length).fill(0);
  const wBestCount = new Array(foregrounds.length).fill(0);
  const aBestCount = new Array(foregrounds.length).fill(0);
  const addW = (code, count) => { wBestCount[code & 15] += count; wLevelCount[code >> 4] += count; };
  const addA = (code, count) => { aBestCount[code & 15] += count; aLevelCount[code >> 4] += count; };
  for (let wk = 0; wk < wRegions; wk++) {
    const count = wCount[wk];
    addW(wCodes[wk], count);
    if (count) for (const x of [wLo[wk], wHi[wk]]) {
      const v = wcagExact(x).value;
      if (v < wMin) wMin = v;
      if (v > wMax) wMax = v;
    }
  }
  for (let ak = 0; ak < aRegions; ak++) {
    const count = aCount[ak];
    addA(aCodes[ak], count);
    if (count) for (const y of [aLo[ak], aHi[ak]]) {
      const v = apcaExact(y).value;
      if (v < aMin) aMin = v;
      if (v > aMax) aMax = v;
    }
  }
  wExactCodes.forEach((c) => addW(c, 1));
  aExactCodes.forEach((c) => addA(c, 1));
  return {
    n, levels, total, codes,
    stats: {
      wcag: { min: wMin, max: wMax, levels: wLevelCount, best: wBestCount, bounds: W.bounds },
      apca: { min: aMin, max: aMax, levels: aLevelCount, best: aBestCount, bounds: A.bounds },
      agreement: { same, different: total - same },
      exact: wExactCodes.length + aExactCodes.length,
      ms: performance.now() - t0,
    },
  };
}

self.onmessage = (e) => {
  const result = compute(e.data);
  self.postMessage({ type: 'done', id: e.data.id, result }, [result.codes.buffer]);
};
