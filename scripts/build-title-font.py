"""Build the small, fixed-heading font used by the desktop UI.

Usage: python scripts/build-title-font.py path/to/NotoSerifSC.ttf
Requires fontTools. The original font and license are from Google Fonts:
https://github.com/google/fonts/tree/main/ofl/notoserifsc
"""
import sys
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

root = Path(__file__).resolve().parents[1]
# Display type is reserved for these fixed labels. Editable/user text uses UI type.
labels = "伴行日程目标与计划新知关于我设置我的日历变更记录有什么需要安排的今天，认识个概念。？"
characters = labels + "".join(chr(i) for i in range(0x20, 0x7f)) + "、：；！“”‘’（）·—…"
font = TTFont(sys.argv[1], recalcTimestamp=False)
options = subset.Options()
options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14, 16, 17]
options.name_legacy = True
options.name_languages = [0x409]
subsetter = subset.Subsetter(options=options)
subsetter.populate(text=characters)
subsetter.subset(font)
font = instantiateVariableFont(font, {"wght": 600}, inplace=True)
for record in font["name"].names:
    names = {1: "Banxing Titles", 2: "SemiBold", 3: "Banxing Titles SemiBold",
             4: "Banxing Titles SemiBold", 6: "BanxingTitles-SemiBold",
             16: "Banxing Titles", 17: "SemiBold"}
    if record.nameID in names:
        record.string = names[record.nameID].encode(record.getEncoding())
destination = root / "ui/fonts/BanxingTitles-Semibold.ttf"
destination.parent.mkdir(parents=True, exist_ok=True)
font.save(destination)
print(f"{destination}: {destination.stat().st_size} bytes, {len(font.getBestCmap())} characters")
