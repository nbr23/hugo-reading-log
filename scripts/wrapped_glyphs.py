# /// script
# requires-python = ">=3.11"
# dependencies = [
#     "fonttools>=4.50",
#     "pyyaml>=6",
#     "skia-pathops>=0.8",
# ]
# ///
import argparse
import json
from math import cos, pi, sin
from pathlib import Path

import pathops
import yaml
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib.path import parse_path

ROOT = Path(__file__).resolve().parent.parent
EM = 2000
EMBLEM_RADIUS = 200


def svg_path(d: str) -> pathops.Path:
    path = pathops.Path()
    parse_path(d, path.getPen())
    return path


def stroked(path: pathops.Path, width: float) -> pathops.Path:
    path.stroke(width, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4)
    path.convertConicsToQuads()
    path.simplify()
    return path


def polygon(points: list[tuple[float, float]]) -> pathops.Path:
    path = pathops.Path()
    pen = path.getPen()
    pen.moveTo(points[0])
    for point in points[1:]:
        pen.lineTo(point)
    pen.closePath()
    return path


def circle(radius: float, cx: float = 0, cy: float = 0) -> pathops.Path:
    left, right = cx - radius, cx + radius
    arc = f"A{radius} {radius} 0 1 1"
    return svg_path(f"M{left} {cy}{arc} {right} {cy}{arc} {left} {cy}Z")


def combine(one: pathops.Path, two: pathops.Path, op: pathops.PathOp) -> pathops.Path:
    return pathops.op(one, two, op)


def seal() -> pathops.Path:
    steps = 192
    edge = []
    for i in range(steps):
        angle = 2 * pi * i / steps
        radius = 194 + 6 * cos(24 * angle)
        edge.append((radius * cos(angle), radius * sin(angle)))
    path = combine(polygon(edge), circle(140), pathops.PathOp.DIFFERENCE)
    for i in range(36):
        angle = 2 * pi * i / 36
        path = combine(path, circle(6, 165 * cos(angle), 165 * sin(angle)), pathops.PathOp.DIFFERENCE)
    return path


def emblem(shapes: list[dict]) -> dict[str, pathops.Path]:
    layers = {"fg": seal(), "accent": pathops.Path()}
    for shape in shapes:
        path = svg_path(shape["d"])
        if "stroke" in shape:
            path = stroked(path, shape["stroke"])
        for name, layer in layers.items():
            op = pathops.PathOp.UNION if name == shape["paint"] else pathops.PathOp.DIFFERENCE
            layers[name] = combine(layer, path, op)
    return layers


def glyph(path: pathops.Path, scale: float, dx: float, dy: float):
    pen = TTGlyphPen(None)
    path.draw(TransformPen(Cu2QuPen(pen, 1.0), (scale, 0, 0, -scale, dx * scale, EM - dy * scale)))
    return pen.glyph()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("version", help="wrapped version to rebuild, e.g. 2026")
    version = parser.parse_args().version
    data = ROOT / "data" / "wrapped" / version
    assets = ROOT / "assets" / "wrapped" / version

    world = json.loads((data / "world_shapes.json").read_text(encoding="utf-8"))
    emblems = yaml.safe_load((data / "emblems.yaml").read_text(encoding="utf-8"))
    land = (assets / "world.svg").read_text(encoding="utf-8").split(' d="')[1].split('"')[0]

    glyphs = {".notdef": TTGlyphPen(None).glyph()}
    cmap = {}

    def add(path: pathops.Path, scale: float, dx: float = 0, dy: float = 0) -> str:
        code = 0xE000 + len(cmap)
        name = f"uni{code:04X}"
        cmap[code] = name
        glyphs[name] = glyph(path, scale, dx, dy)
        return chr(code)

    flat = EM / world["width"]
    badge = EM / (2 * EMBLEM_RADIUS)
    codes = {
        "land": add(svg_path(land), flat),
        "countries": {name: add(svg_path(c["d"]), flat) for name, c in world["countries"].items()},
        "emblems": {
            key: {name: add(path, badge, EMBLEM_RADIUS, EMBLEM_RADIUS) for name, path in emblem(shapes).items()}
            for key, shapes in emblems.items()
        },
    }

    font = FontBuilder(EM, isTTF=True)
    font.setupGlyphOrder(list(glyphs))
    font.setupCharacterMap(cmap)
    font.setupGlyf(glyphs)
    font.setupHorizontalMetrics({name: (0, 0) for name in glyphs})
    font.setupHorizontalHeader(ascent=EM, descent=0)
    font.setupNameTable({"familyName": "Wrapped Glyphs", "styleName": "Regular"})
    font.setupOS2(sTypoAscender=EM, sTypoDescender=0, usWinAscent=EM, usWinDescent=0)
    font.setupPost()
    font.font["head"].created = font.font["head"].modified = 0
    font.save(assets / "glyphs.ttf")
    (data / "glyphs.json").write_text(json.dumps(codes, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
