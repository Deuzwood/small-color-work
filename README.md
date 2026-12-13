# Small Color Work (a luminance and WCAG demonstration)

This repository contains a python script to check the luminance of a color ( `luminance.py` ) and an interactive HTML page to check the WCAG compliance of a color ( `index.html` ).

It compares two contrast models:

- **WCAG 2.2** contrast ratio (1:1 to 21:1, levels AA 4.5 and AAA 7),
- **APCA** lightness contrast Lc ([APCA-W3 0.1.9](https://github.com/Myndex/apca-w3), constants 0.0.98G-4g), the method proposed for WCAG 3.

The mathematical report [docs/tipping-point.md](docs/tipping-point.md) explains where black text starts beating white text (the *tipping point*), why every colour passes AA with black or white (the contrast never drops below √21 ≈ 4.58:1), and how APCA moves that point.

## Context

I was curious about the number of colors that are compliant with the WCAG 2.2 (Web Content Accessibility Guidelines) given a background color and a set a foreground color.

I did it in a few hours, so it's not perfect, there are probably some errors, but it gave me information that I was looking for.

I'm likely to improve it in the future. Feel free to contribute or request any feature or information.

## Usage

### Web page

The page computes everything in the browser (in a Web Worker) and draws on a canvas, so it can show every step down to all 16,777,216 colours.
It loads ES modules, so serve it over HTTP instead of opening the file directly:

```bash
python -m http.server 8000
# then open http://localhost:8000
```

Views: background colours (hover a cell for details, click a square to zoom in), best text colour and level for each model, and where WCAG 2.2 and APCA disagree.
The current settings are kept in the URL, so a view can be shared.

### Tipping point

```bash
python python/tipping_point.py           # closed forms, thresholds and examples
python python/tipping_point.py --brute   # also checks all 16,777,216 colours
```

### Bash

```bash
./run.sh
```

Will run the python script with different values for the step and the colors to test, and write the CSV and JSON files to `output/` (ignored by git). The web page does not need them: it computes everything itself.

### Python

```bash
python python/luminance.py [-h] [-s STEP] [-c COLORS] [-o OUTPUT] [-v]
```

```plain

optional arguments:
  -h, --help          show this help message and exit
  -s, --step          Step (default: 8)
  -c, --colors        Foreground colors tested (default: base)
  -o, --output        Output file, without extension (default: results)
  -v, --verbose       Print the details
  (Allowed values: base (black,white) , primary (red,green,blue), secondary (yellow,magenta,cyan), tertiary (orange,purple,brown), all or extended (red,green,blue,yellow,magenta,cyan,orange,purple,brown))
```

The CSV has the columns `color,bestColor,contrast,compliance` (WCAG 2.2) followed by `apcaBestColor,apcaLc,apcaLevel` (APCA).
The JSON report adds an `apca` section and the `agreement` between both models.

## Results

Checking every background colour (`-s 1`, 16,777,216 colours) with white or black text (`-c base`):

```plain
Min contrast: 4.5825758149421025
Max contrast: 21.0
Colors compliant with level AAA: 10294771
Colors compliant with level AA: 6482445
Colors not compliant: 0
Colors with white (#ffffff) as best color: 5966007
Colors with black (#000000) as best color: 10811209
Colors tested: 16777216 / 16777216
```

These numbers are also in the JSON report (`-o`), and on the web page with step 1.

With APCA, white is the best text colour for 10,856,047 colours (64.71 %), the minimum |Lc| is 54.55,
and both models pick a different text colour for 4,890,040 colours (29.15 %). See [docs/tipping-point.md](docs/tipping-point.md).
