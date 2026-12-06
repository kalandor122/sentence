"""Build the page fonts the PDF actually uses into public/fonts/*.woff2.

The exporter sets the main font with fontspec (src/lib/latex.ts,
typographyPackages): lmroman10 by default, texgyretermes for Times,
texgyrepagella for Palatino, and lmsans10/lmmono10 for the sans and mono
slots. The visual page must draw with the same outlines, or the two sides of the
comparison wrap at different words no matter what the CSS says.

Input: the OpenType files inside the Tectonic bundle cache (they are the ones
the PDF is actually typeset with). Output: subsetted woff2 files, one per family
and style, committed next to the app.

    python scripts/build-fonts.py [--cache ~/.cache/tectonic] [--out public/fonts]

The subset keeps Latin, Latin Extended, Greek, punctuation, currency and the
mathematical operators a paper quotes, and drops the rest (these families do not
cover CJK or Cyrillic in the first place).
"""

import argparse
import pathlib
import sys

FAMILIES = ["lmroman10", "texgyretermes", "texgyrepagella", "lmsans10", "lmmono10"]
STYLES = ["regular", "bold", "italic", "bolditalic"]
# lmmono10 has no bolditalic/oblique pair; lmsans10 uses "oblique" for italics.
ALIASES = {
    ("lmsans10", "italic"): "oblique",
    ("lmsans10", "bolditalic"): "boldoblique",
    ("lmmono10", "bold"): "regular",
    ("lmmono10", "italic"): "italic",
    ("lmmono10", "bolditalic"): "italic",
}

UNICODES = (
    "U+0000-024F,U+0250-02AF,U+02B0-02FF,U+0300-036F,U+0370-03FF,U+0400-045F,"
    "U+1E00-1EFF,U+2000-206F,U+2070-209F,U+20A0-20BF,U+2100-214F,U+2150-218F,"
    "U+2190-21FF,U+2200-22FF,U+2300-23FF,U+2500-257F,U+25A0-25FF,U+2600-26FF,"
    "U+2700-27BF,U+FB00-FB06,U+FFFD"
)


def find_font(cache: pathlib.Path, name: str) -> pathlib.Path | None:
    hits = sorted(cache.rglob(name + ".otf"))
    return hits[-1] if hits else None


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", default=str(pathlib.Path.home() / ".cache/tectonic"))
    parser.add_argument("--out", default="public/fonts")
    args = parser.parse_args()

    from fontTools import subset
    from fontTools.ttLib import TTFont

    cache = pathlib.Path(args.cache).expanduser()
    out = pathlib.Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    missing = []
    written = 0
    for family in FAMILIES:
        for style in STYLES:
            source_style = ALIASES.get((family, style), style)
            src = find_font(cache, f"{family}-{source_style}")
            if src is None:
                missing.append(f"{family}-{source_style}")
                continue
            target = out / f"{family}-{style}.woff2"
            options = subset.Options()
            options.flavor = "woff2"
            options.desubroutinize = True
            options.layout_features = ["*"]
            options.name_IDs = ["*"]
            options.notdef_outline = True
            font = TTFont(src)
            subsetter = subset.Subsetter(options=options)
            subsetter.populate(unicodes=subset.parse_unicodes(UNICODES))
            subsetter.subset(font)
            font.flavor = "woff2"
            font.save(target)
            written += 1
            print(f"{family}-{style:<10} <- {src.name:<28} {target.stat().st_size // 1024:>4} KiB")

    print(f"\n{written} files -> {out}")
    if missing:
        print("missing in cache: " + ", ".join(missing), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
