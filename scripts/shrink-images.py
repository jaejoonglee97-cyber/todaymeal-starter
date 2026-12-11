"""사진(PNG) 용량을 줄여요. 색 수를 64가지로 줄여서 글씨는 또렷하게 두고 파일은 4분의 1쯤으로 작아져요.

    python3 scripts/shrink-images.py docs/images/home.png docs/images/start.png
    python3 scripts/shrink-images.py docs/images          # 폴더 안 PNG 모두

- Pillow 가 필요해요 (pip install pillow). scripts/guide-shots.js 가 사진을 찍은 뒤 이 파일을 불러요.
- 이미 줄인 사진(색 수 256 이하)은 건너뛰어요.
"""
import io
import sys
from pathlib import Path

from PIL import Image

COLORS = 64


def shrink(f: Path) -> tuple[int, int]:
    before = f.stat().st_size
    im = Image.open(f)
    if im.mode == "P":
        return before, before
    q = im.convert("RGB").quantize(COLORS, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    buf = io.BytesIO()
    q.save(buf, "PNG", optimize=True)
    if buf.tell() < before:
        f.write_bytes(buf.getvalue())
    return before, f.stat().st_size


def main(args: list[str]) -> None:
    files: list[Path] = []
    for a in args or ["docs/images"]:
        p = Path(a)
        files += sorted(p.glob("*.png")) if p.is_dir() else [p]
    total_b = total_a = 0
    for f in files:
        b, a = shrink(f)
        total_b += b
        total_a += a
    print(f"사진 {len(files)}장: {total_b // 1024:,}KB → {total_a // 1024:,}KB")


if __name__ == "__main__":
    main(sys.argv[1:])
