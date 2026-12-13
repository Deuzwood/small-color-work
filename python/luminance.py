import argparse
import csv
import datetime
import json
import math
import time

from utils.color_utils import getAllColors, relativeLuminance, color2hex, colors, colors_dic, rgb2hex, \
    toRgb, apcaY, apcaContrast, apcaLevel, APCA_LEVELS

args = None


def checkWcagCompliance(contrast):
    if (contrast >= 7):
        return "AAA"
    elif (contrast >= 4.5):
        return "AA"
    else:
        return "None"


def contrastFromLuminance(luminance1, luminance2):
    return (max(luminance1, luminance2) + 0.05) / \
        (min(luminance1, luminance2) + 0.05)


def calculateContrast(color1, color2):
    luminance1 = relativeLuminance(*toRgb(color1))
    luminance2 = relativeLuminance(*toRgb(color2))
    return contrastFromLuminance(luminance1, luminance2)


def testColors(backgroundColors, foregroundColors):
    # foreground luminances are computed once, not once per background
    foregrounds = []
    for foregroundColor in foregroundColors:
        rgb = toRgb(foregroundColor)
        foregrounds.append(
            (foregroundColor, relativeLuminance(*rgb), apcaY(*rgb)))

    results = []
    for color in backgroundColors:
        bgLuminance = relativeLuminance(*color)
        bgY = apcaY(*color)

        bestColor = None
        bestContrast = None
        apcaBestColor = None
        apcaBestLc = None
        # test with all foreground colors
        for foregroundColor, fgLuminance, fgY in foregrounds:
            contrast = contrastFromLuminance(bgLuminance, fgLuminance)
            lc = apcaContrast(fgY, bgY)  # text first, background second
            if (args.verbose):
                print("Testing color " + str(
                    rgb2hex(color)) + " with color " + str(color2hex(foregroundColor)) +
                    " (" + str(contrast) + ", Lc " + str(lc) + ")")

            # ties keep the first foreground color
            if (bestColor == None or contrast > bestContrast):
                bestColor = foregroundColor
                bestContrast = contrast
            if (apcaBestColor == None or abs(lc) > abs(apcaBestLc)):
                apcaBestColor = foregroundColor
                apcaBestLc = lc

        results.append({"color": color, "bestColor": bestColor,
                        "contrast": bestContrast,
                        "compliance": checkWcagCompliance(bestContrast),
                        "apcaBestColor": apcaBestColor,
                        "apcaLc": abs(apcaBestLc),
                        "apcaLevel": apcaLevel(apcaBestLc)})
    return results


def main(colorsToTest, increment):
    # create array of all colors of the grid
    colors = getAllColors(increment)

    results = testColors(colors, colorsToTest)
    rapport = {}
    minContrast = 21
    maxContrast = 1
    numAAA = 0
    numAA = 0
    testedColors = {}

    minLc = None
    maxLc = None
    apcaLevels = {level: 0 for level in APCA_LEVELS + ["None"]}
    apcaColors = {}
    same = 0

    for result in results:
        if (result["contrast"] < minContrast):
            minContrast = result["contrast"]
        if (result["contrast"] > maxContrast):
            maxContrast = result["contrast"]

        if (result["compliance"] == "AAA"):
            numAAA += 1
        elif (result["compliance"] == "AA"):
            numAA += 1

        if (result["bestColor"] not in testedColors):
            testedColors[result["bestColor"]] = 1
        else:
            testedColors[result["bestColor"]] += 1

        # APCA
        if (minLc == None or result["apcaLc"] < minLc):
            minLc = result["apcaLc"]
        if (maxLc == None or result["apcaLc"] > maxLc):
            maxLc = result["apcaLc"]
        apcaLevels[result["apcaLevel"]] += 1
        apcaHex = color2hex(result["apcaBestColor"])
        apcaColors[apcaHex] = apcaColors.get(apcaHex, 0) + 1
        if (color2hex(result["bestColor"]) == apcaHex):
            same += 1

    if (args.verbose):
        print("Number of colors that are compliant with level AAA: " + str(numAAA))
        print("Number of colors that are compliant with level AA: " + str(numAA))
        print("Number of colors that are not compliant: " +
              str(len(results) - numAAA - numAA))
        print("Min contrast: " + str(minContrast))
        print("Max contrast: " + str(maxContrast))
        print("APCA min |Lc|: " + str(minLc))
        print("APCA max |Lc|: " + str(maxLc))
        print("APCA levels: " + str(apcaLevels))
        print("WCAG and APCA agree on " + str(same) + " / " +
              str(len(results)) + " colors")

    rapport["contrast"] = {"min": round(
        minContrast, 2), "max": round(maxContrast, 2)}
    rapport["compliance"] = {"AAA": numAAA, "AA": numAA,
                             "None": len(results) - numAAA - numAA}

    rapport["bestColors"] = {}
    for color in testedColors:
        if (args.verbose):
            print("Number of colors with " + str(color2hex(color)) +
                  " as best color: " + str(testedColors[color]))
        rapport["bestColors"][color2hex(color)] = testedColors[color]

    if (args.verbose):
        print("Number of colors tested: " +
              str(len(results)) + " / " + str(int(math.pow(256, 3))))
    rapport["colors"] = {"tested": len(
        results), "total": int(math.pow(256, 3))}

    rapport["apca"] = {
        "lc": {"min": round(minLc, 1), "max": round(maxLc, 1)},
        "levels": apcaLevels,
        "bestColors": apcaColors
    }
    rapport["agreement"] = {"same": same, "different": len(results) - same}

    writeResults(results)
    writeRapport(rapport)


def writeResults(results):
    with open(args.output + ".csv", 'w', newline='') as csvfile:
        # the first four columns are kept unchanged for existing consumers
        fieldnames = ['color', 'bestColor', 'contrast', 'compliance',
                      'apcaBestColor', 'apcaLc', 'apcaLevel']
        writer = csv.DictWriter(csvfile, fieldnames=fieldnames)
        writer.writeheader()
        for result in results:
            writer.writerow({
                "color": color2hex(result["color"]),
                "bestColor": color2hex(result["bestColor"]),
                "contrast": round(result["contrast"], 2),
                "compliance": result["compliance"],
                "apcaBestColor": color2hex(result["apcaBestColor"]),
                "apcaLc": round(result["apcaLc"], 1),
                "apcaLevel": result["apcaLevel"]
            })


def writeRapport(rapport):
    with open(args.output + ".json", 'w') as jsonfile:
        json.dump(rapport, jsonfile, indent=4)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("-s", "--step", help="step",
                        type=int, default=8)
    parser.add_argument("-c", "--colors", help="color",
                        type=str, default="base")
    parser.add_argument("-v", "--verbose", help="increase output verbosity",
                        action="store_true", default=False)
    parser.add_argument("-o", "--output", help="output file",
                        type=str, default="results")

    args = parser.parse_args()

    if (args.step < 1 or args.step > 255):
        parser.error("the step must be between 1 and 255")

    try:
        args.colors = colors[args.colors]
    except KeyError:
        print("Argument " + str(args.colors) + " is not valid")
        print("Valid arguments are: " + str(list(colors.keys())))
        exit(1)

    if (args.verbose):
        print("Running with colors " + str(args.colors) + " and step " +
              str(args.step), "will output to " + str(args.output))

    timer = time.time()

    main(args.colors, args.step)

    timer = time.time() - timer
    timer = str(datetime.timedelta(seconds=timer))
    print("Execution time: " + timer + " (hh:mm:ss)")
