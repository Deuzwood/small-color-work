# The tipping point of colour contrast

> Report for issue #2: *how can we find the tipping point of colour contrast?*
> Issue #1 adds APCA, so both WCAG 2.x and APCA are covered.
> The numbers below can be reproduced with [`python/tipping_point.py`](../python/tipping_point.py) (see [Reproduce](#reproduce)).

The issue shows four backgrounds in a row: `#008060` and `#008080` get white text,
then `#0080a0` and `#0080c0` get black text, with contrasts 4.93, 4.77, 4.60 and 4.85.
The contrast first falls and then rises again, and the text colour flips somewhere in between.
This document works out exactly where that flip (the **tipping point**) happens, why
the contrast is lowest there, and how the answer changes with another set of text colours or with APCA.

## 1. Definitions (WCAG 2.x)

### 1.1 Relative luminance

An 8-bit channel $`c \in \{0,\dots,255\}`$ is first scaled to $s = c/255$ and then linearised:

```math
\operatorname{lin}(s) =
\begin{cases}
\dfrac{s}{12.92} & \text{if } s \le 0.04045,\\[6pt]
\left(\dfrac{s + 0.055}{1.055}\right)^{2.4} & \text{otherwise.}
\end{cases}
```

The relative luminance of a colour $(R, G, B)$ is

```math
L = 0.2126\,\operatorname{lin}(R) + 0.7152\,\operatorname{lin}(G) + 0.0722\,\operatorname{lin}(B), \qquad 0 \le L \le 1 .
```

WCAG 2.2 uses the threshold 0.04045 (older texts say 0.03928). For 8-bit colours the
two give the same result, because no value $c/255$ lies between them ($10/255 \approx 0.03922$, $11/255 \approx 0.04314$).

### 1.2 Contrast ratio

For two luminances $L_1 \ge L_2$:

```math
C = \frac{L_1 + 0.05}{L_2 + 0.05}, \qquad 1 \le C \le 21 .
```

Level **AA** (normal text) needs $C \ge 4.5$ and level **AAA** needs $C \ge 7$.

## 2. Black or white text

White has $L = 1$ and black has $L = 0$. On a background of luminance $L$:

```math
C_{\text{white}}(L) = \frac{1.05}{L + 0.05}, \qquad C_{\text{black}}(L) = \frac{L + 0.05}{0.05}.
```

$C_{\text{white}}$ strictly **decreases** with $L$ and $C_{\text{black}}$ strictly **increases** with $L$.
So the best contrast $\max(C_{\text{white}}, C_{\text{black}})$ has a V shape: it falls while white wins,
reaches its minimum where the two curves cross, then rises while black wins. That crossing is the tipping point:

```math
\frac{1.05}{L^\star + 0.05} = \frac{L^\star + 0.05}{0.05}
\iff (L^\star + 0.05)^2 = 0.05 \cdot 1.05 = 0.0525
\iff L^\star = \sqrt{0.0525} - 0.05 \approx 0.179129 .
```

The contrast at the tipping point is the same for both colours:

```math
C^\star = \frac{L^\star + 0.05}{0.05} = \sqrt{\frac{1.05}{0.05}} = \sqrt{21} \approx 4.5825757 .
```

**Consequences**

* **Why the README minimum is 4.5825758…** Every background gets at least $\sqrt{21}$, and equality would only
  happen at $L = L^\star$ exactly. The 8-bit colour closest to the tipping plane is `#cf0dcc`, with
  contrast 4.5825758149, about $1.2\cdot10^{-7}$ above $\sqrt{21}$.
* **Why 0 colours fail AA.** $\sqrt{21} \approx 4.58 > 4.5$, so with black/white text *every* sRGB background
  reaches AA. The margin is small (0.08), and it is the only reason the "not compliant" count is zero.
* **AAA band.** $C_{\text{white}} \ge 7 \iff L \le 1.05/7 - 0.05 = 0.1$ and
  $C_{\text{black}} \ge 7 \iff L \ge 7 \cdot 0.05 - 0.05 = 0.3$.
  Backgrounds with $0.1 < L < 0.3$ can reach AA but never AAA, whichever text colour is used.
* **Double-AA band.** $C_{\text{white}} \ge 4.5 \iff L \le 1.05/4.5 - 0.05 \approx 0.183333$ and
  $C_{\text{black}} \ge 4.5 \iff L \ge 0.175$. Only in the narrow band $0.175 \le L \le 0.183333$
  do *both* black and white pass AA. Outside it, only the "best" colour passes.

| Background luminance | White | Black | Best level |
| --- | --- | --- | --- |
| $L \le 0.1$ | $\ge 7$ | $\le 3$ | AAA (white) |
| $0.1 < L < 0.175$ | AA | fails | AA (white) |
| $0.175 \le L \le 0.183333$ | AA | AA | AA (either; white up to $L^\star$, then black) |
| $0.183333 < L < 0.3$ | fails | AA | AA (black) |
| $L \ge 0.3$ | $\le 3$ | $\ge 7$ | AAA (black) |

## 3. Geometry of the tipping set

In **linear** RGB $(r, g, b) = (\operatorname{lin}(R), \operatorname{lin}(G), \operatorname{lin}(B))$
the tipping set is a plane that cuts the unit cube:

```math
0.2126\,r + 0.7152\,g + 0.0722\,b = L^\star \approx 0.179129 .
```

In the sRGB cube (the 8-bit values people actually write) this plane becomes a **curved surface**,
because each axis goes through the non-linear $\operatorname{lin}$ function. Every background on the dark
side of the surface takes white text and every background on the light side takes black.

### 3.1 Thresholds along a single axis

Setting all the other channels to zero and solving $\operatorname{lin}(c/255) = L^\star / w$ gives:

| Line in the cube | Needed linear value $L^\star / w$ | 8-bit threshold | Meaning |
| --- | --- | --- | --- |
| Grey $(v,v,v)$, $w = 1$ | 0.179129 | **117.38** | greys $\le$ `#757575` → white, $\ge$ `#767676` → black |
| Pure red $(v,0,0)$, $w = 0.2126$ | 0.842562 | **236.47** | red $\ge 237$ → black |
| Pure green $(0,v,0)$, $w = 0.7152$ | 0.250460 | **137.08** | green $\ge 138$ → black |
| Pure blue $(0,0,v)$, $w = 0.0722$ | 2.4810 > 1 | none | every pure blue takes white |

The grey row explains a well-known colour. `#767676` is famous as the lightest grey that still gets 4.5:1
against white (4.54:1; `#777777` only gets 4.48:1). It is also the first grey on which black beats white
(4.62 vs 4.54). Both facts come from the double-AA band being so narrow ($0.175 \le L \le 0.1833$).

| Grey | $L$ | White | Black | Best |
| --- | --- | --- | --- | --- |
| `#757575` | 0.177888 | 4.6075 | 4.5578 | white |
| `#767676` | 0.181164 | 4.5422 | 4.6233 | black |
| `#777777` | 0.184475 | 4.4781 | 4.6895 | black |

### 3.2 The cells from the issue

All four cells have $R = 0$, $G = 128$ and only blue changes, so they lie on one line of the cube that crosses the tipping surface:

| Background | $L$ | Side of $L^\star$ | White | Black | Best (WCAG) |
| --- | --- | --- | --- | --- | --- |
| `#008060` | 0.162829 | below | **4.934** | 4.257 | white |
| `#008080` | 0.169969 | below | **4.773** | 4.399 | white |
| `#0080a0` | 0.179764 | above | 4.570 | **4.595** | black |
| `#0080c0` | 0.192441 | above | 4.331 | **4.849** | black |

As blue increases, $L$ increases, so white's contrast falls and black's contrast rises. The best contrast
therefore dips towards $\sqrt{21}$ and then climbs again. On this line the exact switch is at
blue $\approx 158.17$: `#00809e` ($L = 0.179070$) is the last white cell (4.5838 vs 4.5814) and
`#00809f` ($L = 0.179415$) is the first black cell (4.5883 vs 4.5768). `#0080a0` lies just above $L^\star$,
so the two contrasts are almost equal there (4.570 and 4.595), and both pass AA.

## 4. Any set of text colours

The repository also tests other foreground sets (`primary`, `secondary`, `all`, …). The analysis carries over.

### 4.1 Only the darkest and the lightest colour can win

Write $u = \ln(L_{bg} + 0.05)$ and $v_i = \ln(L_i + 0.05)$ for each candidate text colour $i$. Then

```math
\ln C(bg, i) = \lvert u - v_i \rvert .
```

Maximising contrast therefore means picking the point $v_i$ **farthest** from $u$ on the real line, and the
farthest point of a finite set is always one of its two ends. Only the darkest candidate ($L_d$) and the lightest
($L_l$) can ever be the best text colour. All intermediate colours lose on every background.

### 4.2 Tipping point and worst case

The two ends are equally far from $u$ at the midpoint $u^\star = (v_d + v_l)/2$, which gives

```math
L^\star = \sqrt{(L_d + 0.05)(L_l + 0.05)} - 0.05, \qquad
C_{\min} = e^{(v_l - v_d)/2} = \sqrt{\frac{L_l + 0.05}{L_d + 0.05}} .
```

So the tipping point is the **geometric mean** of the two extremes in the shifted space $L + 0.05$, and the worst
background gets the square root of the contrast between the two extreme text colours. With black and white
($L_d = 0$, $L_l = 1$) this gives back $L^\star = \sqrt{0.0525} - 0.05$ and $C_{\min} = \sqrt{21}$.

### 4.3 Check against the repository's `all` set

| Colour | Hex | $L$ |
| --- | --- | --- |
| purple | `#800080` | 0.061477 |
| blue | `#0000ff` | 0.072200 |
| brown | `#a52a2a` | 0.098224 |
| red | `#ff0000` | 0.212600 |
| magenta | `#ff00ff` | 0.284800 |
| orange | `#ffa500` | 0.481703 |
| green | `#00ff00` | 0.715200 |
| cyan | `#00ffff` | 0.787400 |
| yellow | `#ffff00` | 0.927800 |

The formula predicts:

* only **purple** `#800080` (darkest) and **yellow** `#ffff00` (lightest) can win;
* tipping luminance $L^\star = \sqrt{0.111477 \cdot 0.977800} - 0.05 \approx 0.280155$;
* worst-case contrast $\sqrt{0.977800 / 0.111477} \approx 2.9616$, far below 4.5, so many backgrounds fail;
* best possible contrast $(0.9278 + 0.05)/0.05 = 19.556$ (yellow on black).

`python python/luminance.py -c all -s 4` (grid step 4, 262,144 backgrounds) reports exactly this: the only best colours
are `#ffff00` (144,441) and `#800080` (117,703), with min contrast 2.96 and max 19.56. The script recomputes the same grid and gets
the same counts (and AAA 55,143, AA 101,155, fail 105,846).

## 5. APCA

APCA (Accessible Perceptual Contrast Algorithm) is the contrast method proposed for WCAG 3. It gives a signed
**lightness contrast** $L_c$ in place of a ratio. We use **APCA-W3 0.1.9** with the constants **0.0.98G-4g** (SAPC-8).

### 5.1 Definitions

Screen luminance uses a plain 2.4 gamma (no linear segment) and slightly different coefficients:

```math
Y = 0.2126729\left(\tfrac{R}{255}\right)^{2.4} + 0.7151522\left(\tfrac{G}{255}\right)^{2.4} + 0.0721750\left(\tfrac{B}{255}\right)^{2.4}.
```

A soft clamp is applied to very dark colours: if $Y \le 0.022$, then $Y \leftarrow Y + (0.022 - Y)^{1.414}$.
If $\lvert Y_{bg} - Y_{txt}\rvert < 0.0005$, then $L_c = 0$. Otherwise:

* **Normal polarity** (background brighter, dark text):
  $`S = 1.14\,(Y_{bg}^{0.56} - Y_{txt}^{0.57})`$, and $L_c = 0$ if $S < 0.1$, else $`L_c = 100\,(S - 0.027)`$.
* **Reverse polarity** (light text on darker background):
  $`S = 1.14\,(Y_{bg}^{0.65} - Y_{txt}^{0.62})`$, and $L_c = 0$ if $S > -0.1$, else $`L_c = 100\,(S + 0.027)`$, which is negative.

Black text has clamped luminance $t_0 = 0.022^{1.414} \approx 0.0045309$ ($t_0^{0.57} \approx 0.046135$).
White has $Y = 1.0000001$, which is 1 in practice.

### 5.2 Tipping point

For a background $Y$ (away from the clipping zones):

```math
\lvert L_c^{\text{white}}(Y)\rvert = 100\left[1.14\,(1 - Y^{0.65}) - 0.027\right], \qquad
L_c^{\text{black}}(Y) = 100\left[1.14\,(Y^{0.56} - t_0^{0.57}) - 0.027\right].
```

The first decreases and the second increases with $Y$, so again there is a single crossing. Both polarities use the same
scale (1.14) and offset (0.027), so these cancel and the tipping condition reduces to

```math
(Y^\star)^{0.56} + (Y^\star)^{0.65} = 1 + t_0^{0.57} \approx 1.046135 .
```

The left-hand side increases strictly with $Y$, so the root is unique. Bisection gives

```math
Y^\star \approx 0.341955, \qquad \lvert L_c^\star\rvert \approx 54.5475 .
```

Solving with the full $L_c$ functions (white $Y = 1.0000001$, clamps included) gives the same $Y^\star$ to six decimals.

### 5.3 Thresholds along a single axis

Solving $w \cdot (c/255)^{2.4} = Y^\star$:

| Line in the cube | 8-bit threshold | Meaning |
| --- | --- | --- |
| Grey $(v,v,v)$ | **163.06** | greys $\le$ `#a3a3a3` (163) → white, $\ge$ `#a4a4a4` → black (WCAG: 117) |
| Pure red $(v,0,0)$ | 310.80 > 255 | every pure red takes white (WCAG: black from 237) |
| Pure green $(0,v,0)$ | **187.51** | green $\ge 188$ → black (WCAG: 138) |
| Pure blue $(0,0,v)$ | 487.57 > 255 | every pure blue takes white |

On `#a3a3a3` white gets $L_c = -54.583$ and black $54.514$. On `#a4a4a4` white gets $-54.039$ and black $55.030$.

### 5.4 Why the tipping point moves so much

In lightness terms (CIE $L^*$, for intuition only), the WCAG tipping point is at about **49.4** (a middle grey),
while the APCA tipping point is at about **65.1**. APCA moves the switch towards light backgrounds for three reasons:

1. **WCAG's flare term.** The $+0.05$ in WCAG strongly compresses the dark end of the scale. Black text "gains"
   contrast very quickly as the background brightens, so WCAG hands mid-tones to black.
2. **Polarity.** APCA uses different exponents for dark-on-light (0.56 / 0.57) and light-on-dark (0.65 / 0.62).
   On a mid-tone, white text scores better than the symmetric WCAG ratio suggests.
3. **Black is not zero.** The soft clamp gives black text an effective luminance $t_0 > 0$, which slightly penalises it.

The extremes argument from section 4 still holds. For a given background, dark-on-light $L_c$ increases as the text gets
darker, and light-on-dark $\lvert L_c\rvert$ increases as the text gets lighter. So only the darkest and the lightest
candidate can win. For a general set the tipping point solves
$Y^{0.56} + Y^{0.65} = t_l^{0.62} + t_d^{0.57}$, with $t_d, t_l$ the clamped luminances of the two extremes.

### 5.5 APCA levels reachable with black or white

The simplified ("Bronze") guide maps $\lvert L_c\rvert$ to uses:

| $\lvert L_c\rvert$ | Use |
| --- | --- |
| 90 | preferred for body text |
| 75 | minimum for body text |
| 60 | minimum for other content text |
| 45 | minimum for large / heading text |
| 30 | absolute minimum for any text (placeholder, disabled) |
| 15 | minimum for non-text elements |

Inverting the two formulas of 5.2 gives, for a level $\ell$:

```math
\text{white reaches } \ell \iff Y \le \left(1 - \frac{\ell/100 + 0.027}{1.14}\right)^{1/0.65}, \qquad
\text{black reaches } \ell \iff Y \ge \left(\frac{\ell/100 + 0.027}{1.14} + t_0^{0.57}\right)^{1/0.56}.
```

| Level | White iff $Y \le$ | Black iff $Y \ge$ |
| --- | --- | --- |
| 90 | 0.07572 | 0.76277 |
| 75 | 0.17194 | 0.56689 |
| 60 | 0.29274 | 0.39704 |
| 45 | 0.43437 | 0.25435 |
| 30 | 0.59447 | 0.14034 |
| 15 | 0.77137 | 0.05718 |

For levels 90, 75 and 60 the two intervals do not overlap. In particular, backgrounds with
$0.29274 < Y < 0.39704$ cannot reach $L_c$ 60 with either black or white: they are limited to large text. From level 45 down the
intervals overlap, and because $\lvert L_c^\star\rvert \approx 54.55 > 45$ every background reaches at least 45.
This is APCA's version of "0 colours fail AA".

With APCA, all four cells from the issue take **white**: $L_c$ is $-79.0$, $-78.0$, $-76.6$ and $-74.8$, against
$30.5$ to $34.8$ for black. All of them are well below $Y^\star$.

## 6. Full-gamut results

All 16,777,216 sRGB backgrounds, black or white text, computed by brute force (`--brute`).

### 6.1 WCAG 2.x

| Quantity | Colours | Share |
| --- | ---: | ---: |
| White is best | 5,966,007 | 35.56 % |
| Black is best | 10,811,209 | 64.44 % |
| AAA ($\ge 7$) | 10,294,771 | 61.36 % |
| AA only ($4.5 \le C < 7$) | 6,482,445 | 38.64 % |
| Fail ($< 4.5$) | 0 | 0.00 % |

Minimum best contrast 4.5825758149 (at `#cf0dcc`), maximum 21. These are the README numbers, now explained by
$\sqrt{21}$ and by the band $0.1 < L < 0.3$.

### 6.2 APCA-W3 0.1.9

| Quantity | Colours | Share |
| --- | ---: | ---: |
| White is best | 10,856,047 | 64.71 % |
| Black is best | 5,921,169 | 35.29 % |
| $\lvert L_c\rvert \ge 90$ | 3,181,122 | 18.96 % |
| $75 \le \lvert L_c\rvert < 90$ | 5,739,873 | 34.21 % |
| $60 \le \lvert L_c\rvert < 75$ | 5,931,120 | 35.35 % |
| $45 \le \lvert L_c\rvert < 60$ | 1,925,101 | 11.47 % |
| $\lvert L_c\rvert < 45$ | 0 | 0.00 % |

Minimum best $\lvert L_c\rvert$ 54.5475 (at `#44addd`), matching $\lvert L_c^\star\rvert$.

Footnote: a few colours sit within about $10^{-5}$ of an $L_c$ threshold, so the counts at the exact thresholds can
change by a couple of colours with floating-point details (`pow` implementation, or white taken as $Y = 1$ instead of
$1.0000001$). For example, $Y_{\text{white}} = 1$ gives 3,181,120 / 5,739,874 / 5,931,120 / 1,925,102.
The other counts do not change.

### 6.3 WCAG vs APCA

The two models choose a **different text colour for 4,890,040 backgrounds (29.15 %)**. The roles are mirrored:
WCAG gives black to about two thirds of the gamut, and APCA gives white to about two thirds.
$5{,}966{,}007 + 4{,}890{,}040 = 10{,}856{,}047$: every background where WCAG picks white also gets white
under APCA. The disagreement goes one way only: WCAG says black where APCA says white.

## 7. Discussion

**Practical takeaways**

* The tipping point is not arbitrary. It is the background where the two candidates are equally good, and it is
  always where the best contrast is **lowest**. Designs that need margin should keep backgrounds away from it:
  $L^\star \approx 0.179$ for WCAG and $Y^\star \approx 0.342$ for APCA.
* WCAG 2 favours **black** on mid-tones and APCA favours **white**. A typical case is orange `#ff6700`:
  WCAG gives black 7.19:1 against white's 2.92:1, so white fails. APCA prefers white ($L_c$ −59.9 vs 49.5 for black).
  This matches the common observation that white on saturated orange or blue is easier to read than WCAG 2 suggests.
* With any text-colour palette, only its darkest and lightest members matter for the "best colour" question, and the
  worst background gets the square root of their mutual contrast (WCAG). For AA on every background with two text
  colours, you need $(L_l + 0.05)/(L_d + 0.05) \ge 4.5^2 = 20.25$. Black and white (21) pass, and so do only pairs very close to them.

**Caveats**

* APCA is **not normative**. It is a candidate for WCAG 3, which is still a draft, and its constants have changed
  between versions. The results here are for APCA-W3 0.1.9 / 0.0.98G-4g.
* $L_c$ values **cannot be converted** to WCAG ratios. The two scales measure different things, and polarity matters in APCA.
* Full APCA conformance uses **lookup tables** that depend on font size and weight. The Bronze levels used above
  (90/75/60/45/30/15) are the simplified version.
* Both models compare two flat colours. Anti-aliasing, font weight, ambient light and colour-vision deficiencies are
  not modelled.

## Reproduce

```bash
python python/tipping_point.py           # closed forms, thresholds, examples, step-4 check of the 'all' set
python python/tipping_point.py --brute   # also scans all 16,777,216 colours (≈15 s to a few minutes)
python python/tipping_point.py --set red,green,blue   # generalised formula for another foreground set
```

The script uses only the standard library and does not import `utils/`, so it is an independent check of
`luminance.py`. The interactive page `index.html` has a tipping-point section, which plots both models' curves for the
selected text colours and places any background you pick on them. It also has a "Where WCAG 2.2 and APCA disagree" view.
