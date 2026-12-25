"""Cut Noto Sans TC and JP down to the characters the page uses.

    python site/fonts/subset.py <folder with NotoSansTC-VF.ttf and NotoSansJP-VF.ttf>

Run it again after changing the Japanese or Chinese copy; `npm run check` says
when a character is missing. Needs fonttools and brotli.
"""
import pathlib, re, sys
from fontTools import subset, ttLib
from fontTools.varLib import instancer

here = pathlib.Path(__file__).resolve().parent
root = here.parent.parent
text = "".join((root / f).read_text("utf-8") for f in ("site/copy.mjs", "src/js/words.mjs"))
chars = sorted(set(re.findall(r"[\u2000-\uffef]", text)))
for name in ("TC", "JP"):
    font = ttLib.TTFont(pathlib.Path(sys.argv[1]) / f"NotoSans{name}-VF.ttf")
    options = subset.Options(layout_features=["palt", "kern", "vert"], flavor="woff2")
    cut = subset.Subsetter(options)
    cut.populate(text="".join(chars))
    cut.subset(font)
    font = instancer.instantiateVariableFont(font, {"wght": (500, 900)})
    font.flavor = "woff2"
    font.save(here / f"noto-{name.lower()}.woff2")
(here / "coverage.txt").write_text("".join(chars) + "\n", "utf-8")
