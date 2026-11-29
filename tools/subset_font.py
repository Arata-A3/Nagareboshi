"""日本語フォント（Noto Sans JP）から、ゲームで使っている文字だけを抜き出して fonts/NotoSansJP-subset.woff2 を作る。

使い方:
    python tools/subset_font.py

- 画面の文字を足したり変えたりしたら、これを動かし直す（tests/run.mjs が、足りない文字がないか確かめる）。
- 元のフォント（約 10MB）は %TEMP%/nagareboshi-font/ に取ってきて使い回す。リポジトリには入れない。
- 必要なもの: pip install fonttools brotli
"""
import os
import tempfile
import urllib.request
from pathlib import Path

from fontTools import subset

ROOT = Path(__file__).resolve().parent.parent
SRC_URL = "https://github.com/google/fonts/raw/main/ofl/notosansjp/NotoSansJP%5Bwght%5D.ttf"
CACHE = Path(tempfile.gettempdir()) / "nagareboshi-font" / "NotoSansJP[wght].ttf"
OUT = ROOT / "fonts" / "NotoSansJP-subset.woff2"
# 入れた文字の一覧（テストで、画面の文字が足りているかを確かめるのに使う）
CHARS_OUT = ROOT / "fonts" / "NotoSansJP-subset.txt"
# 文字を集めるファイル（画面に出る文字はここにすべてある）
SOURCES = ["index.html", "app.js", "version.json"]
# 入力されうる記号や数字など、ファイルに無くても入れておく文字
EXTRA = "".join(chr(c) for c in range(0x20, 0x7F)) + "、。・ー「」『』（）！？…〜：／％＋−×→"


def main():
    if not CACHE.exists():
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        print("元のフォントを取ってきます…")
        urllib.request.urlretrieve(SRC_URL, CACHE)

    chars = set(EXTRA)
    for name in SOURCES:
        chars |= set((ROOT / name).read_text(encoding="utf-8"))
    chars = sorted(c for c in chars if ord(c) >= 0x20)

    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.notdef_outline = True
    font = subset.load_font(str(CACHE), options)
    sub = subset.Subsetter(options)
    sub.populate(text="".join(chars))
    sub.subset(font)
    OUT.parent.mkdir(exist_ok=True)
    subset.save_font(font, str(OUT), options)
    CHARS_OUT.write_text("".join(chars), encoding="utf-8")
    print(f"{OUT.relative_to(ROOT)}: {len(chars)} 文字, {os.path.getsize(OUT) // 1024} KB")


if __name__ == "__main__":
    main()
