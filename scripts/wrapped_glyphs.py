# /// script
# requires-python = ">=3.11"
# dependencies = [
#     "fonttools>=4.50",
#     "pyyaml>=6",
#     "skia-pathops>=0.8",
# ]
# ///
import json
from math import cos, floor, pi, sin
from pathlib import Path

import pathops
import yaml
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib.path import parse_path

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / "assets" / "fonts" / "wrapped-glyphs.ttf"
CODES = ROOT / "data" / "wrapped_glyphs.json"
EM = 2000
EMBLEM_RADIUS = 200
CONTOUR_RADIUS = 700
CONTOUR_VARIANTS = 12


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


def contours(seed: int) -> pathops.Path:
    phases = [2 * pi * (n - floor(n)) for n in (seed * k * 0.618034 for k in range(1, 5))]
    rings, steps = 13, 150
    result = pathops.Path()
    for ring in range(1, rings + 1):
        drift = 9 * (rings - ring)
        points = []
        for i in range(steps):
            a = 2 * pi * i / steps
            bend = 1 + 0.17 * sin(2 * a + phases[0] + 0.1 * ring) + 0.1 * sin(3 * a + phases[1] + 0.13 * ring)
            bend += 0.045 * sin(5 * a + phases[2])
            radius = 42 * ring * bend
            points.append((radius * cos(a) + drift * cos(phases[3]), radius * sin(a) + drift * sin(phases[3])))
        stroked(polygon(points), 3).draw(result.getPen())
    return result


def glyph(path: pathops.Path, scale: float, dx: float, dy: float):
    pen = TTGlyphPen(None)
    path.draw(TransformPen(Cu2QuPen(pen, 1.0), (scale, 0, 0, -scale, dx * scale, EM - dy * scale)))
    return pen.glyph()


def main() -> None:
    world = json.loads((ROOT / "data" / "world_shapes.json").read_text(encoding="utf-8"))
    emblems = yaml.safe_load((ROOT / "data" / "wrapped_emblems.yaml").read_text(encoding="utf-8"))
    land = (ROOT / "assets" / "wrapped" / "world.svg").read_text(encoding="utf-8").split(' d="')[1].split('"')[0]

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
    lines = EM / (2 * CONTOUR_RADIUS)
    codes = {
        "land": add(svg_path(land), flat),
        "countries": {name: add(svg_path(c["d"]), flat) for name, c in world["countries"].items()},
        "emblems": {
            key: {name: add(path, badge, EMBLEM_RADIUS, EMBLEM_RADIUS) for name, path in emblem(shapes).items()}
            for key, shapes in emblems.items()
        },
        "contours": [add(contours(seed), lines, CONTOUR_RADIUS, CONTOUR_RADIUS) for seed in range(1, CONTOUR_VARIANTS + 1)],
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
    font.save(FONT)
    CODES.write_text(json.dumps(codes, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
