# Description: This file contains the color parser for the project

import math


colors_dic = {
    'white': (255, 255, 255),
    'black': (0, 0, 0),
    # primary colors
    'red': (255, 0, 0),
    'green': (0, 255, 0),
    'blue': (0, 0, 255),
    # secondary colors
    'yellow': (255, 255, 0),
    'magenta': (255, 0, 255),
    'cyan': (0, 255, 255),
    # tertiary colors
    'orange': (255, 165, 0),
    'purple': (128, 0, 128),
    'brown': (165, 42, 42),
}

base_colors = ["white", "black"]
primary_colors = ["red", "green", "blue"]
secondary_colors = ["yellow", "magenta", "cyan"]
tertiary_colors = ["orange", "purple", "brown"]
extended_colors = primary_colors + secondary_colors + tertiary_colors


def getAllColors(step=1):
    # every background colour of the RGB grid, one every `step` values
    colors = []
    for r in range(0, 256, step):
        for g in range(0, 256, step):
            for b in range(0, 256, step):
                colors.append([r, g, b])
    return colors


def rgb2hex(rgb):
    return '#%02x%02x%02x' % (rgb[0], rgb[1], rgb[2])


def color2hex(color):
    if (isinstance(color, str)):
        color = colors_dic[color]
    return rgb2hex(color)


def toRgb(color):
    if (isinstance(color, str)):
        return colors_dic[color]
    return color


# --- WCAG 2.2 relative luminance -------------------------------------------

def luminanceFromBit(_8bit):
    sRGB = _8bit / 255
    return sRGB / 12.92 if (sRGB <= 0.04045) else math.pow((sRGB + 0.055) / 1.055, 2.4)


# lookup table: linearised value of each 8-bit channel (256 entries)
WCAG_LINEAR = [luminanceFromBit(i) for i in range(256)]


def relativeLuminance(R8bit, G8bit, B8bit):
    return 0.2126 * WCAG_LINEAR[R8bit] + 0.7152 * \
        WCAG_LINEAR[G8bit] + 0.0722 * WCAG_LINEAR[B8bit]


# --- APCA-W3 0.1.9 (constants 0.0.98G-4g) -----------------------------------

# lookup table: simple 2.4 power curve of each 8-bit channel (256 entries)
APCA_LINEAR = [math.pow(i / 255, 2.4) for i in range(256)]

APCA_BLACK_THRESHOLD = 0.022
APCA_BLACK_CLAMP = 1.414
APCA_DELTA_Y_MIN = 0.0005
APCA_SCALE = 1.14
APCA_LOW_CLIP = 0.1
APCA_LOW_OFFSET = 0.027


def apcaY(R8bit, G8bit, B8bit):
    return 0.2126729 * APCA_LINEAR[R8bit] + 0.7151522 * \
        APCA_LINEAR[G8bit] + 0.0721750 * APCA_LINEAR[B8bit]


def apcaContrast(txtY, bgY):
    # signed Lc: positive = dark text on light background,
    # negative = light text on dark background. Text first, background second.
    if (txtY <= APCA_BLACK_THRESHOLD):
        txtY += math.pow(APCA_BLACK_THRESHOLD - txtY, APCA_BLACK_CLAMP)
    if (bgY <= APCA_BLACK_THRESHOLD):
        bgY += math.pow(APCA_BLACK_THRESHOLD - bgY, APCA_BLACK_CLAMP)

    if (abs(bgY - txtY) < APCA_DELTA_Y_MIN):
        return 0.0

    if (bgY > txtY):
        # normal polarity: dark text on light background
        sapc = (math.pow(bgY, 0.56) - math.pow(txtY, 0.57)) * APCA_SCALE
        output = 0.0 if (sapc < APCA_LOW_CLIP) else sapc - APCA_LOW_OFFSET
    else:
        # reverse polarity: light text on dark background
        sapc = (math.pow(bgY, 0.65) - math.pow(txtY, 0.62)) * APCA_SCALE
        output = 0.0 if (sapc > -APCA_LOW_CLIP) else sapc + APCA_LOW_OFFSET

    return output * 100


# APCA Bronze (simple mode) levels, on |Lc|
APCA_LEVELS = ["90", "75", "60", "45", "30", "15"]


def apcaLevel(lc):
    lc = abs(lc)
    for level in APCA_LEVELS:
        if (lc >= int(level)):
            return level
    return "None"


colors = {
    "base": base_colors,
    "primary":  primary_colors,
    "secondary": secondary_colors,
    "tertiary": tertiary_colors,
    "extended": extended_colors,
    "all": extended_colors
}
