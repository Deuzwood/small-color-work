"""Tipping point of colour contrast: where the best text colour switches.

Companion script of docs/tipping-point.md. Standard library only, no imports
from utils/, so the numbers can be checked independently of luminance.py.

    python python/tipping_point.py           # closed forms, thresholds, examples
    python python/tipping_point.py --brute   # + all 16,777,216 sRGB colours

Models:
  * WCAG 2.x relative luminance and contrast ratio (L1 + 0.05) / (L2 + 0.05).
  * APCA-W3 0.1.9, constants 0.0.98G-4g (SAPC-8), signed Lc value.
"""

import argparse
import math
import time

# --------------------------------------------------------------------------
# WCAG 2.x
# --------------------------------------------------------------------------

WCAG_COEF = (0.2126, 0.7152, 0.0722)


def wcag_lin(c8):
    """sRGB 8-bit channel -> linear value (WCAG 2.2 uses the 0.04045 threshold)."""
    s = c8 / 255
    return s / 12.92 if s <= 0.04045 else ((s + 0.055) / 1.055) ** 2.4


def wcag_unlin(v):
    """Linear value -> sRGB channel in [0, 1] (inverse of wcag_lin / 255)."""
    return v * 12.92 if v <= 0.04045 / 12.92 else 1.055 * v ** (1 / 2.4) - 0.055


def wcag_lum(rgb):
    r, g, b = rgb
    return WCAG_COEF[0] * wcag_lin(r) + WCAG_COEF[1] * wcag_lin(g) + WCAG_COEF[2] * wcag_lin(b)


def wcag_ratio(l1, l2):
    return (max(l1, l2) + 0.05) / (min(l1, l2) + 0.05)


# --------------------------------------------------------------------------
# APCA-W3 0.1.9 (constants 0.0.98G-4g)
# --------------------------------------------------------------------------

APCA_COEF = (0.2126729, 0.7151522, 0.0721750)
MAIN_TRC = 2.4
NORM_BG, NORM_TXT = 0.56, 0.57
REV_TXT, REV_BG = 0.62, 0.65
BLK_THRS, BLK_CLMP = 0.022, 1.414
SCALE_BOW = SCALE_WOB = 1.14
LO_BOW_OFFSET = LO_WOB_OFFSET = 0.027
DELTA_Y_MIN, LO_CLIP = 0.0005, 0.1


def apca_y(rgb):
    r, g, b = rgb
    return (APCA_COEF[0] * (r / 255) ** MAIN_TRC + APCA_COEF[1] * (g / 255) ** MAIN_TRC
            + APCA_COEF[2] * (b / 255) ** MAIN_TRC)


def apca_clamp(y):
    return y if y > BLK_THRS else y + (BLK_THRS - y) ** BLK_CLMP


def apca_lc(y_txt, y_bg):
    """Signed Lc. Positive: dark text on light bg. Negative: light text on dark bg."""
    t, b = apca_clamp(y_txt), apca_clamp(y_bg)
    if abs(b - t) < DELTA_Y_MIN:
        return 0.0
    if b > t:
        s = (b ** NORM_BG - t ** NORM_TXT) * SCALE_BOW
        return 0.0 if s < LO_CLIP else (s - LO_BOW_OFFSET) * 100
    s = (b ** REV_BG - t ** REV_TXT) * SCALE_WOB
    return 0.0 if s > -LO_CLIP else (s + LO_WOB_OFFSET) * 100


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------

def bisect(f, lo, hi, iters=200):
    """Root of a function with f(lo) and f(hi) of opposite signs."""
    flo = f(lo)
    for _ in range(iters):
        mid = (lo + hi) / 2
        fm = f(mid)
        if (fm < 0) == (flo < 0):
            lo, flo = mid, fm
        else:
            hi = mid
    return (lo + hi) / 2


def cie_lightness(y):
    """CIE 1976 L* of a relative luminance (for intuition only)."""
    return 116 * y ** (1 / 3) - 16 if y > (6 / 29) ** 3 else y * (29 / 3) ** 3


def hx(rgb):
    return "#%02x%02x%02x" % tuple(rgb)


def parse_hex(s):
    s = s.lstrip("#")
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))


def title(text):
    print()
    print(text)
    print("-" * len(text))


WHITE, BLACK = (255, 255, 255), (0, 0, 0)

NAMED = {
    "red": (255, 0, 0), "green": (0, 255, 0), "blue": (0, 0, 255),
    "yellow": (255, 255, 0), "magenta": (255, 0, 255), "cyan": (0, 255, 255),
    "orange": (255, 165, 0), "purple": (128, 0, 128), "brown": (165, 42, 42),
    "white": WHITE, "black": BLACK,
}
ALL_SET = ["red", "green", "blue", "yellow", "magenta", "cyan", "orange", "purple", "brown"]


# --------------------------------------------------------------------------
# WCAG analysis
# --------------------------------------------------------------------------

def wcag_section():
    title("WCAG 2.x, black vs white")
    l_star = math.sqrt(0.05 * 1.05) - 0.05
    c_star = 1.05 / (l_star + 0.05)
    print(f"Tipping luminance  L* = sqrt(0.0525) - 0.05 = {l_star:.9f}")
    print(f"Contrast at L*         = sqrt(21)           = {c_star:.10f}  (sqrt(21) = {math.sqrt(21):.10f})")
    print(f"White >= 4.5 iff L <= 1.05/4.5 - 0.05 = {1.05 / 4.5 - 0.05:.6f}")
    print(f"Black >= 4.5 iff L >= 4.5*0.05 - 0.05 = {4.5 * 0.05 - 0.05:.6f}")
    print(f"White >= 7   iff L <= 1.05/7 - 0.05   = {1.05 / 7 - 0.05:.6f}")
    print(f"Black >= 7   iff L >= 7*0.05 - 0.05   = {7 * 0.05 - 0.05:.6f}")

    title("WCAG 2.x, 8-bit channel thresholds for L = L*")
    for name, coef in (("grey", 1.0), ("red", WCAG_COEF[0]), ("green", WCAG_COEF[1]), ("blue", WCAG_COEF[2])):
        need = l_star / coef
        if need > 1:
            print(f"{name:6s}: needs linear value {need:.4f} > 1 -> never reaches L*, always white")
        else:
            print(f"{name:6s}: threshold {255 * wcag_unlin(need):.2f} / 255 (linear {need:.6f})")
    for v in (117, 118, 119):
        g = (v, v, v)
        l = wcag_lum(g)
        print(f"  {hx(g)}: L = {l:.6f}  white {1.05 / (l + 0.05):.4f}  black {(l + 0.05) / 0.05:.4f}"
              f"  -> {'white' if 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 else 'black'}")
    return l_star


def issue_cells(l_star, y_star):
    title("Issue #2 cells (WCAG and APCA)")
    print(f"{'colour':8s} {'L (WCAG)':>9s} {'side':>5s} {'white':>7s} {'black':>7s} {'best':>6s}"
          f" | {'Y (APCA)':>9s} {'Lc white':>9s} {'Lc black':>9s} {'best':>6s}")
    for h in ("#008060", "#008080", "#0080a0", "#0080c0"):
        rgb = parse_hex(h)
        l = wcag_lum(rgb)
        cw, cb = 1.05 / (l + 0.05), (l + 0.05) / 0.05
        y = apca_y(rgb)
        lw, lb = apca_lc(1.0 * sum(APCA_COEF), y), apca_lc(0.0, y)
        print(f"{h:8s} {l:9.6f} {'<' if l < l_star else '>':>5s} {cw:7.3f} {cb:7.3f}"
              f" {'white' if cw > cb else 'black':>6s} | {y:9.6f} {lw:9.3f} {lb:9.3f}"
              f" {'white' if abs(lw) > abs(lb) else 'black':>6s}")
    # exact switch along #0080xx
    base = WCAG_COEF[1] * wcag_lin(128)
    need = (l_star - base) / WCAG_COEF[2]
    b_star = 255 * wcag_unlin(need)
    print(f"Along #0080xx the WCAG switch is at blue = {b_star:.2f} "
          f"({hx((0, 128, int(b_star)))} white, {hx((0, 128, int(b_star) + 1))} black)")
    for b in (int(b_star), int(b_star) + 1):
        rgb = (0, 128, b)
        l = wcag_lum(rgb)
        print(f"  {hx(rgb)}: L = {l:.6f} white {1.05 / (l + 0.05):.4f} black {(l + 0.05) / 0.05:.4f}")


# --------------------------------------------------------------------------
# Generalisation to any foreground set
# --------------------------------------------------------------------------

def general_section(names, grid_step):
    title("Generalisation: any set of foreground colours (WCAG)")
    lums = {n: wcag_lum(NAMED[n]) for n in names}
    for n in sorted(names, key=lambda n: lums[n]):
        print(f"  {n:8s} {hx(NAMED[n])}  L = {lums[n]:.6f}")
    d = min(names, key=lambda n: lums[n])
    l = max(names, key=lambda n: lums[n])
    ld, ll = lums[d], lums[l]
    l_star = math.sqrt((ld + 0.05) * (ll + 0.05)) - 0.05
    worst = math.sqrt((ll + 0.05) / (ld + 0.05))
    print(f"Darkest {d} ({hx(NAMED[d])}), lightest {l} ({hx(NAMED[l])})")
    print(f"L* = sqrt((Ld+0.05)(Ll+0.05)) - 0.05 = {l_star:.6f}")
    print(f"Worst-case best contrast sqrt((Ll+0.05)/(Ld+0.05)) = {worst:.6f}")
    print(f"Best contrast ever = (Ll+0.05)/0.05 on black = {(ll + 0.05) / 0.05:.4f}")

    # grid check, same grid as `luminance.py -c all -s <step>`
    vals = range(0, 256, grid_step)
    lin = {v: wcag_lin(v) for v in vals}
    fg = [(n, lums[n]) for n in names]
    wins, mn, mx = {}, 99.0, 0.0
    aaa = aa = 0
    for r in vals:
        for g in vals:
            for b in vals:
                lb = WCAG_COEF[0] * lin[r] + WCAG_COEF[1] * lin[g] + WCAG_COEF[2] * lin[b]
                best, bn = -1.0, None
                for n, lf in fg:
                    c = (max(lb, lf) + 0.05) / (min(lb, lf) + 0.05)
                    if c > best:
                        best, bn = c, n
                wins[bn] = wins.get(bn, 0) + 1
                mn, mx = min(mn, best), max(mx, best)
                aaa += best >= 7
                aa += 4.5 <= best < 7
    total = len(vals) ** 3
    print(f"Grid check, step {grid_step} ({total} backgrounds): winners "
          + ", ".join(f"{n} {hx(NAMED[n])}: {c}" for n, c in sorted(wins.items(), key=lambda t: -t[1])))
    print(f"  min {mn:.4f}  max {mx:.4f}  AAA {aaa}  AA {aa}  fail {total - aaa - aa}")


# --------------------------------------------------------------------------
# APCA analysis
# --------------------------------------------------------------------------

def apca_section():
    title("APCA-W3 0.1.9, black vs white")
    t0 = apca_clamp(0.0)
    y_white = sum(APCA_COEF)
    print(f"Black text clamped Y t0 = 0.022^1.414 = {t0:.7f}   (t0^0.57 = {t0 ** NORM_TXT:.6f})")
    print(f"White Y = sum of coefficients = {y_white:.7f}")

    def lc_white(y):
        return -apca_lc(y_white, y)

    def lc_black(y):
        return apca_lc(0.0, y)

    # closed equation (white Y taken as 1): Y^0.56 + Y^0.65 = 1 + t0^0.57
    y_eq = bisect(lambda y: y ** NORM_BG + y ** REV_BG - 1 - t0 ** NORM_TXT, 0.03, 1.0)
    y_star = bisect(lambda y: lc_white(y) - lc_black(y), 0.03, 1.0)
    print(f"Y* from Y^0.56 + Y^0.65 = 1 + t0^0.57 : {y_eq:.6f}")
    print(f"Y* from the full Lc functions           : {y_star:.6f}")
    print(f"|Lc| at Y*: white {lc_white(y_star):.4f}  black {lc_black(y_star):.4f}")
    l_star = math.sqrt(0.0525) - 0.05
    print(f"CIE L* (lightness) of the tipping points: WCAG {cie_lightness(l_star):.1f}, APCA {cie_lightness(y_star):.1f}")

    title("APCA, 8-bit channel thresholds for Y = Y*")
    for name, coef in (("grey", y_white), ("red", APCA_COEF[0]), ("green", APCA_COEF[1]), ("blue", APCA_COEF[2])):
        v = 255 * (y_star / coef) ** (1 / MAIN_TRC)
        note = " > 255 -> never reached, always white" if v > 255 else ""
        print(f"{name:6s}: threshold {v:.2f}{note}")
    for v in (163, 164):
        g = (v, v, v)
        y = apca_y(g)
        print(f"  {hx(g)}: Y = {y:.6f}  Lc white {apca_lc(y_white, y):.3f}  Lc black {apca_lc(0.0, y):.3f}")

    title("APCA Bronze levels reachable with white / black")
    print(f"{'Lc':>4s} {'white iff Y <=':>15s} {'black iff Y >=':>15s}")
    for level in (90, 75, 60, 45, 30, 15):
        s = level / 100
        yw = (y_white ** REV_TXT - (s + LO_WOB_OFFSET) / SCALE_WOB) ** (1 / REV_BG)
        yb = ((s + LO_BOW_OFFSET) / SCALE_BOW + t0 ** NORM_TXT) ** (1 / NORM_BG)
        print(f"{level:4d} {yw:15.5f} {yb:15.5f}")
    return y_star


def orange_example():
    title("Example: orange #ff6700")
    rgb = parse_hex("#ff6700")
    l = wcag_lum(rgb)
    y = apca_y(rgb)
    print(f"WCAG: L = {l:.4f}  white {1.05 / (l + 0.05):.2f}:1  black {(l + 0.05) / 0.05:.2f}:1")
    print(f"APCA: Y = {y:.4f}  Lc white {apca_lc(sum(APCA_COEF), y):.1f}  Lc black {apca_lc(0.0, y):.1f}")


# --------------------------------------------------------------------------
# Brute force over the full gamut
# --------------------------------------------------------------------------

def brute():
    title("Brute force over all 16,777,216 colours (black/white text)")
    t = time.time()
    wl = [wcag_lin(v) for v in range(256)]
    wr = [WCAG_COEF[0] * x for x in wl]
    wg = [WCAG_COEF[1] * x for x in wl]
    wb = [WCAG_COEF[2] * x for x in wl]
    ar = [APCA_COEF[0] * (v / 255) ** MAIN_TRC for v in range(256)]
    ag = [APCA_COEF[1] * (v / 255) ** MAIN_TRC for v in range(256)]
    ab = [APCA_COEF[2] * (v / 255) ** MAIN_TRC for v in range(256)]
    y_white = sum(APCA_COEF)
    t0 = apca_clamp(0.0)
    t0n = t0 ** NORM_TXT
    yw_rev = apca_clamp(y_white) ** REV_TXT

    w_white = w_black = aaa = aa = fail = 0
    w_min, w_min_c, w_max = 99.0, None, 0.0
    a_white = a_black = 0
    bins = [0, 0, 0, 0, 0]  # >=90, 75-90, 60-75, 45-60, <45
    a_min, a_min_c = 999.0, None
    differ = 0
    for r in range(256):
        for g in range(256):
            wrg = wr[r] + wg[g]
            arg = ar[r] + ag[g]
            for b in range(256):
                # WCAG (same summation order as luminance.py)
                l = wrg + wb[b]
                cw = 1.05 / (l + 0.05)
                cb = (l + 0.05) / 0.05
                if cw >= cb:  # ties go to white, as in luminance.py (white listed first)
                    w_is_white, c = True, cw
                    w_white += 1
                else:
                    w_is_white, c = False, cb
                    w_black += 1
                if c >= 7:
                    aaa += 1
                elif c >= 4.5:
                    aa += 1
                else:
                    fail += 1
                if c < w_min:
                    w_min, w_min_c = c, (r, g, b)
                if c > w_max:
                    w_max = c
                # APCA
                y = arg + ab[b]
                yc = y if y > BLK_THRS else y + (BLK_THRS - y) ** BLK_CLMP
                # white text (reverse polarity)
                if abs(yc - y_white) < DELTA_Y_MIN:
                    lw = 0.0
                else:
                    s = (yc ** REV_BG - yw_rev) * SCALE_WOB
                    lw = 0.0 if s > -LO_CLIP else -(s + LO_WOB_OFFSET) * 100
                # black text (normal polarity)
                if abs(yc - t0) < DELTA_Y_MIN:
                    lb = 0.0
                else:
                    s = (yc ** NORM_BG - t0n) * SCALE_BOW
                    lb = 0.0 if s < LO_CLIP else (s - LO_BOW_OFFSET) * 100
                if lw >= lb:
                    a_is_white, m = True, lw
                    a_white += 1
                else:
                    a_is_white, m = False, lb
                    a_black += 1
                if m >= 90:
                    bins[0] += 1
                elif m >= 75:
                    bins[1] += 1
                elif m >= 60:
                    bins[2] += 1
                elif m >= 45:
                    bins[3] += 1
                else:
                    bins[4] += 1
                if m < a_min:
                    a_min, a_min_c = m, (r, g, b)
                if a_is_white != w_is_white:
                    differ += 1
    n = 256 ** 3

    def pct(k):
        return f"{k:>10,d}  ({100 * k / n:6.2f} %)"

    print("WCAG 2.x")
    print(f"  white best      {pct(w_white)}")
    print(f"  black best      {pct(w_black)}")
    print(f"  AAA (>= 7)      {pct(aaa)}")
    print(f"  AA  (4.5 - 7)   {pct(aa)}")
    print(f"  fail (< 4.5)    {pct(fail)}")
    print(f"  min contrast    {w_min:.10f} at {hx(w_min_c)}   max {w_max:.4f}")
    print("APCA-W3 0.1.9")
    print(f"  white best      {pct(a_white)}")
    print(f"  black best      {pct(a_black)}")
    for label, k in zip(("|Lc| >= 90", "75 <= |Lc| < 90", "60 <= |Lc| < 75", "45 <= |Lc| < 60", "|Lc| < 45"), bins):
        print(f"  {label:16s}{pct(k)}")
    print(f"  min |Lc|        {a_min:.4f} at {hx(a_min_c)}")
    print(f"Different choice WCAG vs APCA {pct(differ)}")
    print(f"(brute force took {time.time() - t:.1f} s)")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--brute", action="store_true", help="also scan all 16,777,216 sRGB colours")
    parser.add_argument("--set", default=",".join(ALL_SET),
                        help="comma-separated foreground colours for the generalised formula "
                             f"(names from: {', '.join(NAMED)}; default: the repo's 'all' set)")
    parser.add_argument("--grid-step", type=int, default=4,
                        help="grid step used to check the generalised formula (default 4, "
                             "as luminance.py -c all -s 4)")
    args = parser.parse_args()

    l_star = wcag_section()
    y_star = apca_section()
    issue_cells(l_star, y_star)
    orange_example()
    general_section([s.strip() for s in args.set.split(",")], args.grid_step)
    if args.brute:
        brute()


if __name__ == "__main__":
    main()
