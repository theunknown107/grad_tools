"""The Python candidate: one result document in, one prediction out. CPU only.

    python reader.py <corpus-dir> <out.json> [name-filter]

Pipeline
  PDF    PyMuPDF text layer; a page without one is rendered at 200 dpi
  image  RapidOCR = PaddleOCR PP-OCRv4 detection + recognition on ONNX Runtime,
         on a picture turned upright and levelled from the detected line angles
  table  subject codes anchor the rows, printed headings name the columns, and
         a cell the detector missed is cropped and recognised on its own
  checks internal + external = total; SGPA recomputed from credits and grades

A benchmark candidate, NOT part of the app. See
docs/architecture/DOCUMENT_PROCESSING_ENGINE_DECISION.md.
"""

from __future__ import annotations

import json
import math
import re
import sys
import time
from dataclasses import dataclass
from pathlib import Path

START = time.perf_counter()

import cv2  # noqa: E402
import pymupdf as fitz  # noqa: E402
import numpy as np  # noqa: E402
import psutil  # noqa: E402
from rapidocr_onnxruntime import RapidOCR  # noqa: E402

CODE = re.compile(r"^(1?B[A-Z]{2,6}\d{3}[A-Z]?|(?:10|15|17|18|21)[A-Z]{2,6}\d{2,3}[A-Z]?)(?![A-Z0-9])")
SEAT = re.compile(r"(?<![A-Z0-9])(\d[A-Z]{2}\d{2}[A-Z]{2}\d{3})(?!\d)")
SEMESTER = re.compile(r"semester\s*[:\-]?\s*(\d{1,2})(?!\d)", re.I)
STATUSES = {"P", "F", "A", "W", "X", "NE"}
GRADES = {"O": 10, "A+": 9, "A": 8, "B+": 7, "B": 6, "C": 5, "P": 4, "F": 0, "PP": 0, "NP": 0}
#: Heading words, most specific first: "Credits Earned" is not "Credits".
HEADINGS = [
    ("internal", r"INTERNAL"), ("external", r"EXTERNAL"), ("earned", r"EARNED"),
    ("grade", r"GRADE"), ("credits", r"CREDITS?"), ("total", r"TOTAL"),
    ("status", r"RESULT"), ("date", r"ANNOUNCED|UPDATED"), ("title", r"NAME|TITLE"),
]
#: The key printed under a result table; never part of a title.
LEGEND = re.compile(r"NOMENCLATURE|->|NOT ELIGIBLE|SGPA|CGPA|TOTAL CREDITS", re.I)
MAX_PAGES = 4
SURE = 0.80


@dataclass
class Box:
    text: str
    x0: float
    y0: float
    x1: float
    y1: float
    conf: float = 1.0

    @property
    def cx(self): return (self.x0 + self.x1) / 2
    @property
    def cy(self): return (self.y0 + self.y1) / 2
    @property
    def h(self): return self.y1 - self.y0


# -------------------------------------------------------------------- engine


class Engine:
    def __init__(self):
        self.ocr = RapidOCR(intra_op_num_threads=4, inter_op_num_threads=1)
        op = self.ocr.text_rec.postprocess_op
        space, chars = len(op.character) - 1, op.character

        def decode(preds, *_args, **_kwargs):
            """Greedy CTC, but a gap the model half-believes is a space is one.

            The multilingual model drops spaces between Latin words. In the
            blank run between two characters it still gives ' ' some weight.
            """
            out = []
            for p in preds:
                ids, text, confs, gap, last = p.argmax(1), [], [], 0.0, 0
                for t, i in enumerate(ids):
                    if i == 0:
                        gap = max(gap, float(p[t, space]))
                    elif i != last:
                        if gap > 0.08 and text and i != space and text[-1] != " ":
                            text.append(" ")
                        text.append(chars[i])
                        confs.append(float(p[t, i]))
                        gap = 0.0
                    last = i
                out.append(("".join(text).strip(), float(np.mean(confs)) if confs else 0.0))
            return out

        self.ocr.text_rec.postprocess_op = decode

    def words(self, image) -> list[tuple[np.ndarray, str, float]]:
        found, _ = self.ocr(image, use_cls=False)
        return [(np.array(q, dtype=float), t, float(c)) for q, t, c in found or []]

    def cell(self, image, x0, y0, x1, y1):
        """One cell recognised without detection: how a lone digit is recovered."""
        crop = image[max(0, int(y0)) : int(y1), max(0, int(x0)) : int(x1)]
        if crop.shape[0] < 6 or crop.shape[1] < 6:
            return "", 0.0
        ink = cv2.adaptiveThreshold(cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY), 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, 31, 12)
        ys, xs = np.where(ink > 0)
        if len(xs) < 8:
            return "", 0.0
        pad = 4
        tight = crop[max(0, ys.min() - pad) : ys.max() + pad, max(0, xs.min() - pad) : xs.max() + pad]
        (text, conf), = self.ocr.text_rec([tight])[0]
        return text, conf


def turned(image, degrees):
    h, w = image.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), degrees, 1.0)
    cos, sin = abs(m[0, 0]), abs(m[0, 1])
    nw, nh = int(h * sin + w * cos), int(h * cos + w * sin)
    m[0, 2] += nw / 2 - w / 2
    m[1, 2] += nh / 2 - h / 2
    return cv2.warpAffine(image, m, (nw, nh), borderValue=(255, 255, 255), flags=cv2.INTER_CUBIC)


def read_image(engine, image):
    """Upright, level, light-background picture, and the text found on it."""
    if float(np.median(image)) < 110:  # a dark-mode screenshot
        image = 255 - image
    if max(image.shape[:2]) < 1400:
        k = min(2.0, 1400 / max(image.shape[:2]))
        image = cv2.resize(image, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
    words = engine.words(image)
    tall = [np.ptp(q[:, 1]) > 1.5 * np.ptp(q[:, 0]) for q, t, _ in words if len(t) > 3]
    if tall and sum(tall) > len(tall) / 2:
        tries = []
        for quarter in (cv2.ROTATE_90_COUNTERCLOCKWISE, cv2.ROTATE_90_CLOCKWISE):
            candidate = cv2.rotate(image, quarter)
            got = engine.words(candidate)
            tries.append((sum(c * len(t) for _, t, c in got), candidate, got))
        _, image, words = max(tries, key=lambda item: item[0])
    angles = [math.degrees(math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0])) for q, t, _ in words if len(t) >= 8]
    if angles and abs(np.median(angles)) > 0.3:
        image = turned(image, float(np.median(angles)))
        words = engine.words(image)
    boxes = [Box(t, q[:, 0].min(), q[:, 1].min(), q[:, 0].max(), q[:, 1].max(), c) for q, t, c in words if t.strip()]
    return image, boxes


def pdf_boxes(page):
    """The text layer as phrases: words of one line at word spacing."""
    out: list[Box] = []
    for x0, y0, x1, y1, word, block, line, _ in page.get_text("words"):
        last = out[-1] if out else None
        if last and last.key == (block, line) and 0 <= x0 - last.x1 < 0.5 * (y1 - y0):
            last.text += " " + word
            last.x1, last.y1 = x1, max(last.y1, y1)
        else:
            box = Box(word, x0, y0, x1, y1)
            box.key = (block, line)
            out.append(box)
    return out


# --------------------------------------------------------------------- table


def number(text):
    """A mark or credit. In a numeric column O can only be 0, and l or I only 1."""
    text = re.sub(r"[\s.,|]", "", text).replace("O", "0").replace("o", "0").replace("l", "1").replace("I", "1")
    return int(text) if re.fullmatch(r"\d{1,3}", text) else None


def split_codes(boxes):
    """A code box that swallowed its title is cut in two."""
    out = []
    for b in boxes:
        text = b.text.strip().lstrip("'\"|.:")
        m = CODE.match(text.replace(" ", "")) if CODE.match(text) is None else CODE.match(text)
        if m and CODE.match(text) and len(text) > m.end() + 1:
            cut = b.x0 + (b.x1 - b.x0) * m.end() / len(text)
            out += [Box(m.group(1), b.x0, b.y0, cut, b.y1, b.conf), Box(text[m.end():].strip(), cut + 1, b.y0, b.x1, b.y1, b.conf)]
        elif m:
            out.append(Box(m.group(1), b.x0, b.y0, b.x1, b.y1, b.conf))
        else:
            out.append(b)
    return out


def tables(boxes):
    """Runs of code-anchored rows, each with the headings printed above it."""
    anchors = sorted((b for b in boxes if CODE.match(b.text)), key=lambda b: b.cy)
    if not anchors:
        return []
    column = float(np.median([a.x0 for a in anchors]))
    anchors = [a for a in anchors if abs(a.x0 - column) < 6 * a.h]
    height = float(np.median([a.h for a in anchors]))
    heads = [b for b in boxes if re.search(r"INTERNAL|EXTERNAL|CREDITS|GRADE$|RESULT$|TITLE|SUBJECT NAME", b.text.upper()) and not CODE.match(b.text)]
    groups, current = [], [anchors[0]]
    for a in anchors[1:]:
        between = [h for h in heads if current[-1].cy + height < h.cy < a.cy - height]
        if len(between) >= 2:
            groups.append(current)
            current = []
        current.append(a)
    groups.append(current)
    return [(g, height) for g in groups]


def columns_for(boxes, rows, height):
    """Column name -> x-range, from the headings above the first row."""
    top = rows[0].cy
    band = [b for b in boxes if top - 7 * height < b.cy < top - 0.6 * height and not re.search(r"SEMESTER|UNIVERSITY|SEAT|STUDENT|PROVISIONAL|GRADE CARD", b.text.upper())]
    bottom = max((b.cy for b in band if re.search(r"INTERNAL|EXTERNAL|CREDITS|GRADE|RESULT|TOTAL", b.text.upper())), default=None)
    if bottom is None:
        return {}
    stacks: list[Box] = []  # a wrapped heading is one heading
    for b in sorted((b for b in band if bottom - 3.2 * height < b.cy < bottom + 2.2 * height), key=lambda b: b.cy):
        home = next((s for s in stacks if min(s.x1, b.x1) - max(s.x0, b.x0) > 0.3 * min(s.x1 - s.x0, b.x1 - b.x0)), None)
        if home:
            home.text += " " + b.text
            home.x0, home.x1 = min(home.x0, b.x0), max(home.x1, b.x1)
        else:
            stacks.append(Box(b.text, b.x0, b.y0, b.x1, b.y1))
    stacks.sort(key=lambda s: s.cx)
    named = []
    for s in stacks:
        name = next((n for n, pattern in HEADINGS if re.search(pattern, s.text.upper())), None)
        named.append((name, s))
    out = {}
    for i, (name, s) in enumerate(named):
        if name and name not in out:
            left = named[i - 1][1].x1 if i else -1e9
            right = named[i + 1][1].x0 if i + 1 < len(named) else 1e9
            out[name] = (left, right, s)
    return out


def assign(boxes, rows, height, cols):
    """Every box under the headings, to its row and column."""
    lo, hi = rows[0].cy - 4 * height, rows[-1].cy + 4 * height
    cells = [dict() for _ in rows]
    title = cols.get("title")
    fixed = {n: c for n, c in cols.items() if n != "title"}
    left_edge = max(r.x1 for r in rows)
    first_fixed = min((c[2].x0 for n, c in fixed.items() if c[2].cx > left_edge), default=1e9)
    titles = []
    for b in boxes:
        if b in rows or not lo < b.cy < hi or LEGEND.search(b.text):
            continue
        nearest = min(range(len(rows)), key=lambda i: abs(rows[i].cy - b.cy))
        best = max(fixed, key=lambda n: min(fixed[n][2].x1, b.x1) - max(fixed[n][2].x0, b.x0), default=None)
        overlap = min(fixed[best][2].x1, b.x1) - max(fixed[best][2].x0, b.x0) if best else -1
        numeric = number(b.text) is not None or b.text.strip().upper() in STATUSES | set(GRADES)
        if best and (overlap > 0 or (numeric and b.cx > first_fixed - height)) and b.cx > first_fixed - height:
            if overlap <= 0:
                best = min(fixed, key=lambda n: abs(fixed[n][2].cx - b.cx))
            if abs(rows[nearest].cy - b.cy) < 1.2 * height:
                cells[nearest].setdefault(best, []).append(b)
        elif title and b.cx > left_edge - height and b.cx < first_fixed:
            titles.append(b)
    # Lines of one title are set solid; a wider gap starts the next row's title.
    titles.sort(key=lambda b: (round(b.cy / (0.6 * height)), b.x0))
    groups: list[list[Box]] = []
    for b in titles:
        if groups and b.cy - max(x.cy for x in groups[-1]) < 1.45 * height:
            groups[-1].append(b)
        else:
            groups.append([b])
    for g in groups:
        middle = (min(b.cy for b in g) + max(b.cy for b in g)) / 2
        inside = [i for i, r in enumerate(rows) if min(b.y0 for b in g) - 0.3 * height <= r.cy <= max(b.y1 for b in g) + 0.3 * height]
        if len(inside) > 1:  # solid text beside several rows: each line to its own
            for b in g:
                i = min(inside, key=lambda i: abs(rows[i].cy - b.cy))
                cells[i].setdefault("title", []).append(b)
        else:
            i = inside[0] if inside else min(range(len(rows)), key=lambda i: abs(rows[i].cy - middle))
            if abs(rows[i].cy - middle) < 2.2 * height:
                cells[i].setdefault("title", []).append(g[0]) if len(g) == 1 else cells[i].setdefault("title", []).extend(g)
    return cells


def read_table(engine, image, boxes, rows, height):
    cols = columns_for(boxes, rows, height)
    cells = assign(boxes, rows, height, cols)
    marks = {"internal", "external", "total"} <= cols.keys()
    grades = {"credits", "grade"} <= cols.keys()
    if not marks and not grades:
        return None, []
    wanted = ["internal", "external", "total", "status"] if marks else ["credits", "grade"]
    out = []
    for i, (row, cell) in enumerate(zip(rows, cells)):
        low = [row.conf]

        def text(name, seen=None):
            found = " ".join(b.text for b in sorted(cell.get(name, []), key=lambda b: b.x0))
            if cell.get(name):
                low.append(min(b.conf for b in cell[name]))
            usable = (seen(found) is not None) if seen else bool(found)
            if not usable and image is not None and name in cols:
                left, right, head = cols[name]
                x0 = max(left, head.x0 - height) if left > -1e8 else head.x0 - height
                x1 = min(right, head.x1 + height) if right < 1e8 else head.x1 + height
                again, conf = engine.cell(image, x0, row.cy - 0.75 * height, x1, row.cy + 0.75 * height)
                if again and (seen is None or seen(again) is not None):
                    low.append(conf)
                    return again
            return found

        got = {"code": row.text, "title": " ".join(b.text for b in cell.get("title", [])), "semester": None}
        flagged = False
        if marks:
            for name in ("internal", "external", "total"):
                got[name] = number(text(name, number))
            status = re.sub(r"[^A-Z]", "", text("status").upper()) or None
            got["status"] = status
            known = [got[n] for n in ("internal", "external", "total")]
            flagged = None in known or known[0] + known[1] != known[2] or status not in STATUSES
        else:
            got["credits"] = number(text("credits", number))
            letter = text("grade").replace(" ", "").upper().replace("0", "O")
            got["grade"] = letter or None
            earned = number(text("earned", number)) if "earned" in cols else None
            flagged = got["credits"] is None or letter not in GRADES
            if earned is not None and got["credits"] is not None:
                flagged |= earned != (0 if letter in ("F", "NP") else got["credits"])
        got["flagged"] = bool(flagged or min(low) < SURE or not got["title"])
        if any(got.get(n) is not None for n in wanted):
            out.append(got)
    return ("marks" if marks else "grades"), out


def read_document(engine, path):
    if path.suffix == ".pdf":
        doc = fitz.open(path)
        pages = [(pdf_boxes(p), None) for p in doc]
        if not any(b for b, _ in pages):
            if len(doc) > MAX_PAGES:
                raise ValueError("too many scanned pages")
            pages = []
            for p in doc:
                pix = p.get_pixmap(dpi=200, alpha=False)
                k = min(1.0, 2200 / max(pix.width, pix.height))
                image = np.frombuffer(pix.samples, np.uint8).reshape(pix.height, pix.width, 3)[:, :, ::-1].copy()
                image = cv2.resize(image, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) if k < 1 else image
                image, boxes = read_image(engine, image)
                pages.append((boxes, image))
    else:
        image = cv2.imread(str(path))
        if image is None:
            raise ValueError("not an image")
        k = min(1.0, 2200 / max(image.shape[:2]))
        image = cv2.resize(image, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) if k < 1 else image
        image, boxes = read_image(engine, image)
        pages = [(boxes, image)]

    rows, kinds, semester, everything, set_aside = [], set(), None, [], 0
    for boxes, image in pages:
        boxes = split_codes(boxes)
        everything += [b.text for b in sorted(boxes, key=lambda b: (b.cy, b.x0))]
        headings = sorted(((b.cy, int(m.group(1))) for b in boxes if (m := SEMESTER.search(b.text))))
        found = tables(boxes)
        for anchors, height in found:
            kind, got = read_table(engine, image, boxes, anchors, height)
            above = [n for y, n in headings if y < anchors[0].cy]
            semester = above[-1] if above else semester
            if kind is None:
                continue
            kinds.add(kind)
            set_aside += len(anchors) - len(got)
            for r in got:
                r["semester"] = semester if semester and 1 <= semester <= 8 else None
            rows += got
    text = "\n".join(everything)
    tight = text.upper().replace(" ", "")
    figure = lambda name: (m.group(1) if (m := re.search(name + r"[:\-]?(\d{1,2}\.\d{2})(?!\d)", tight)) else None)
    sgpa, cgpa = figure("SGPA"), figure("CGPA")
    seat = SEAT.search(text.upper()) or SEAT.search(re.sub(r"[ ]", "", text.upper()).replace("NUMBER:", "NUMBER: "))
    accepted = bool(rows) and (kinds == {"marks"} and any(r.get("status") for r in rows) or (kinds == {"grades"} and sgpa is not None))
    warned = [] if all(r["semester"] for r in rows) else ["semester"]
    if accepted and kinds == {"grades"}:
        credits = sum(r["credits"] or 0 for r in rows)
        points = sum((r["credits"] or 0) * GRADES.get(r["grade"], 0) for r in rows)
        if not credits or abs(points / credits - float(sgpa)) > 0.0051:
            for r in rows:
                r["flagged"] = True
            warned += ["sgpa", "cgpa"]
    return {"accepted": accepted, "usn": seat.group(1) if seat else None, "sgpa": sgpa, "cgpa": cgpa, "warned": warned, "setAside": set_aside, "rows": rows, "lines": everything}


def main():
    corpus, out = Path(sys.argv[1]), Path(sys.argv[2])
    only = sys.argv[3] if len(sys.argv) > 3 else ""
    engine = Engine()
    engine.words(np.full((64, 256, 3), 255, np.uint8))
    cold = time.perf_counter() - START
    truth = json.loads((corpus / "ground-truth.json").read_text(encoding="utf-8"))
    documents = {}
    for name, spec in truth.items():
        if only not in name:
            continue
        t = time.perf_counter()
        try:
            got = read_document(engine, corpus / spec["file"])
        except ValueError as error:
            got = {"accepted": False, "error": str(error), "rows": []}
        got["ms"] = round((time.perf_counter() - t) * 1000)
        documents[name] = got
    memory = psutil.Process().memory_info()
    out.write_text(json.dumps({"reader": "Python", "coldStartMs": round(cold * 1000), "peakMB": getattr(memory, "peak_wset", memory.rss) >> 20, "documents": documents}), encoding="utf-8")
    print(f"{len(documents)} read, cold start {cold:.1f} s, peak {getattr(memory, 'peak_wset', memory.rss) >> 20} MB")


if __name__ == "__main__":
    main()
