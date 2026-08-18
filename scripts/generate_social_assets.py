#!/usr/bin/env python3
"""Generate deterministic brand and social media artwork from the real UI."""
from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
DEMO = ASSETS / "demo"
SOCIAL = ASSETS / "social"
BRAND = ASSETS / "brand"
SOCIAL.mkdir(parents=True, exist_ok=True)
BRAND.mkdir(parents=True, exist_ok=True)

BG = "#080a0f"
PANEL = "#10141d"
LINE = "#273041"
TEXT = "#e8edf3"
MUTED = "#92a0b3"
GREEN = "#7cffb2"
BLUE = "#6ea8fe"
YELLOW = "#ffca66"
RED = "#ff6b6b"

FONT_REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"
FONT_MONO_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"


def font(size: int, bold: bool = False, mono: bool = False):
    path = FONT_MONO_BOLD if mono and bold else FONT_MONO if mono else FONT_BOLD if bold else FONT_REG
    return ImageFont.truetype(path, size)


def rounded(draw: ImageDraw.ImageDraw, box, radius=18, fill=PANEL, outline=LINE, width=1):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def grid(draw, w, h, step=64):
    for x in range(0, w, step):
        draw.line((x, 0, x, h), fill="#111722", width=1)
    for y in range(0, h, step):
        draw.line((0, y, w, y), fill="#111722", width=1)


def logo_mark(draw, x, y, size=72):
    draw.ellipse((x, y, x+size, y+size), outline=GREEN, width=max(2, size//18))
    draw.line((x+size*0.68, y+size*0.68, x+size*0.98, y+size*0.98), fill=GREEN, width=max(3, size//12))
    for i, height in enumerate((.22, .44, .31)):
        px = x + size*(.29 + i*.16)
        draw.line((px, y+size*.62, px, y+size*(.62-height)), fill=BLUE, width=max(2, size//22))


def wordmark_svg() -> None:
    svg = '''<svg xmlns="http://www.w3.org/2000/svg" width="900" height="180" viewBox="0 0 900 180">
<rect width="900" height="180" fill="none"/>
<g transform="translate(18 20)" fill="none" stroke-linecap="round">
  <circle cx="64" cy="64" r="52" stroke="#7cffb2" stroke-width="8"/>
  <path d="M101 101 L136 136" stroke="#7cffb2" stroke-width="12"/>
  <path d="M46 82 V62 M64 82 V42 M82 82 V54" stroke="#6ea8fe" stroke-width="7"/>
</g>
<text x="178" y="112" fill="#e8edf3" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700" font-size="78" letter-spacing="4">MARKPROBE</text>
</svg>'''
    (BRAND / "markprobe-wordmark.svg").write_text(svg, encoding="utf-8")


def crop_preview(size):
    source = Image.open(DEMO / "markprobe-preview.png").convert("RGB")
    sw, sh = source.size
    tw, th = size
    scale = max(tw/sw, th/sh)
    source = source.resize((int(sw*scale), int(sh*scale)), Image.Resampling.LANCZOS)
    left = (source.width-tw)//2
    top = (source.height-th)//2
    return source.crop((left, top, left+tw, top+th))


def hero() -> None:
    w, h = 1600, 900
    image = Image.new("RGB", (w, h), BG)
    draw = ImageDraw.Draw(image)
    grid(draw, w, h, 72)
    draw.rectangle((0, 0, 660, h), fill=BG)
    logo_mark(draw, 92, 78, 78)
    draw.text((188, 91), "MARKPROBE", font=font(36, True), fill=TEXT)
    draw.text((92, 225), "IS IT AI?", font=font(26, True, True), fill=GREEN)
    draw.multiline_text((92, 280), "DON’T GUESS.\nINSPECT THE\nEVIDENCE.", font=font(66, True), fill=TEXT, spacing=8)
    draw.multiline_text((96, 560), "Watermarks · C2PA · Metadata · Provenance\nOpen source. Local by default.", font=font(22), fill=MUTED, spacing=12)
    screenshot = crop_preview((840, 690)).filter(ImageFilter.GaussianBlur(.15))
    image.paste(screenshot, (690, 105))
    draw.rounded_rectangle((674, 89, 1546, 811), radius=24, outline=LINE, width=2)
    draw.text((96, 786), "markprobe scan  •  web  •  CI  •  SARIF", font=font(17, False, True), fill=BLUE)
    image.save(SOCIAL / "hero-dark.png", quality=95)


def github_preview() -> None:
    w, h = 1280, 640
    image = Image.new("RGB", (w, h), BG)
    draw = ImageDraw.Draw(image)
    grid(draw, w, h, 64)
    logo_mark(draw, 70, 60, 70)
    draw.text((162, 74), "MARKPROBE", font=font(34, True), fill=TEXT)
    draw.text((70, 185), "IS IT AI?", font=font(22, True, True), fill=GREEN)
    draw.multiline_text((70, 225), "DON’T GUESS.\nINSPECT THE EVIDENCE.", font=font(48, True), fill=TEXT, spacing=8)
    rounded(draw, (735, 92, 1208, 548), radius=22)
    draw.text((780, 128), "EVIDENCE SCAN", font=font(18, True, True), fill=MUTED)
    rows = [
        ("C2PA", "OFFICIAL SDK", BLUE),
        ("SYNTHID", "KNOWN-KEY", GREEN),
        ("CLAUDE", "ADAPTER READY", YELLOW),
        ("METADATA", "READY", GREEN),
    ]
    for index, (label, status, color) in enumerate(rows):
        y = 205 + index*72
        draw.text((780, y), label, font=font(20, True, True), fill=TEXT)
        draw.text((1040, y+3), status, font=font(13, True, True), fill=color, anchor="ma")
        draw.line((780, y+43, 1164, y+43), fill=LINE, width=1)
    draw.text((70, 555), "Open-source AI watermark & provenance inspector", font=font(18), fill=MUTED)
    image.save(SOCIAL / "github-social-preview.png", quality=95)


def cli_art() -> None:
    w, h = 1600, 900
    image = Image.new("RGB", (w, h), BG)
    draw = ImageDraw.Draw(image)
    grid(draw, w, h, 72)
    draw.text((84, 70), "ONE ENGINE.", font=font(54, True), fill=TEXT)
    draw.text((84, 132), "WEB, CLI AND CI.", font=font(54, True), fill=GREEN)
    rounded(draw, (84, 250, 930, 790), radius=22, fill="#0b0e14")
    draw.ellipse((112, 278, 128, 294), fill=RED); draw.ellipse((138, 278, 154, 294), fill=YELLOW); draw.ellipse((164, 278, 180, 294), fill=GREEN)
    lines = [
        ("$ markprobe scan generated.png --offline", BLUE),
        ("", TEXT),
        ("ORIGIN", MUTED),
        ("VERIFIED AI INVOLVEMENT", GREEN),
        ("", TEXT),
        ("INTEGRITY", MUTED),
        ("VALID", GREEN),
        ("", TEXT),
        ("C2PA manifest                 VALID", TEXT),
        ("Asset binding                VALID", TEXT),
        ("AI source assertion          PRESENT", TEXT),
        ("Metadata signals             3", TEXT),
    ]
    y = 340
    for text, color in lines:
        draw.text((126, y), text, font=font(18, text in {"VERIFIED AI INVOLVEMENT", "VALID"}, True), fill=color)
        y += 36
    rounded(draw, (990, 250, 1510, 790), radius=22)
    draw.text((1030, 295), "REPORT LAYERS", font=font(17, True, True), fill=MUTED)
    for index, (label, note, color) in enumerate([
        ("01  CRYPTOGRAPHIC", "C2PA signature + binding", GREEN),
        ("02  KEYED WATERMARK", "Provider/profile specific", BLUE),
        ("03  METADATA", "Supporting evidence", YELLOW),
        ("04  HEURISTIC", "Optional, never official", MUTED),
    ]):
        top = 365 + index*92
        draw.text((1030, top), label, font=font(16, True, True), fill=color)
        draw.text((1030, top+32), note, font=font(15), fill=MUTED)
        draw.line((1030, top+67, 1466, top+67), fill=LINE, width=1)
    image.save(SOCIAL / "cli.png", quality=95)


def provider_matrix() -> None:
    w, h = 1600, 900
    image = Image.new("RGB", (w, h), BG)
    draw = ImageDraw.Draw(image)
    grid(draw, w, h, 72)
    draw.text((88, 68), "WHAT CAN ACTUALLY", font=font(48, True), fill=TEXT)
    draw.text((88, 124), "BE VERIFIED?", font=font(48, True), fill=GREEN)
    rounded(draw, (88, 230, 1512, 790), radius=24)
    columns = [100, 525, 885, 1240]
    headers = ["METHOD", "EVIDENCE", "PUBLIC DETECTION", "MARKPROBE"]
    for x, label in zip(columns, headers):
        draw.text((x, 270), label, font=font(15, True, True), fill=MUTED)
    draw.line((100, 315, 1480, 315), fill=LINE, width=2)
    rows = [
        ("C2PA", "Signed provenance", "Available", "READY", GREEN),
        ("Local SynthID", "Known-key watermark", "Exact profile only", "OPTIONAL", BLUE),
        ("Claude", "Provider watermark", "Official endpoint pending", "ADAPTER READY", YELLOW),
        ("Metadata", "Editable signals", "Local parser", "READY", GREEN),
        ("Unicode", "Hidden characters", "Local parser", "READY", GREEN),
    ]
    for index, row in enumerate(rows):
        y = 352 + index*82
        values = row[:4]
        for x, value in zip(columns, values):
            draw.text((x, y), value, font=font(18, x == 100), fill=TEXT if x != 1240 else row[4])
        draw.line((100, y+54, 1480, y+54), fill=LINE, width=1)
    draw.text((90, 828), "No provider access → UNAVAILABLE, never NOT DETECTED.", font=font(18, True, True), fill=YELLOW)
    image.save(SOCIAL / "provider-matrix.png", quality=95)


def robustness_art() -> None:
    w, h = 1600, 900
    image = Image.new("RGB", (w, h), BG)
    draw = ImageDraw.Draw(image)
    grid(draw, w, h, 72)
    draw.text((88, 68), "WATERMARK ROBUSTNESS", font=font(48, True), fill=TEXT)
    draw.text((88, 126), "MEASURE. NEVER INVENT.", font=font(48, True), fill=GREEN)
    rounded(draw, (88, 238, 1512, 790), radius=24)
    left, top, right, bottom = 170, 320, 1435, 700
    for index in range(5):
        y = top + index * (bottom-top)/4
        draw.line((left, y, right, y), fill=LINE, width=1)
        draw.text((142, y), f"{100-index*25}%", font=font(13, False, True), fill=MUTED, anchor="ra")
    for index, label in enumerate(["128", "256", "512", "1024"]):
        x = left + index * (right-left)/3
        draw.line((x, top, x, bottom), fill=LINE, width=1)
        draw.text((x, bottom+34), label + " TOKENS", font=font(13, False, True), fill=MUTED, anchor="ma")
    draw.text((170, 375), "No fabricated curve", font=font(34, True), fill=YELLOW)
    draw.text((170, 425), "Protocol ships first. Scores appear only after a trained detector,", font=font(22), fill=TEXT)
    draw.text((170, 462), "100k negative samples and calibrated thresholds are available.", font=font(22), fill=TEXT)
    draw.text((90, 828), "128 / 256 / 512 / 1024 TOKENS · FPR TARGET 0.1% · EDIT TRANSFORMS", font=font(17, True, True), fill=BLUE)
    image.save(SOCIAL / "robustness.png", quality=95)


if __name__ == "__main__":
    wordmark_svg()
    if not (DEMO / "markprobe-preview.png").exists():
        raise SystemExit("Run scripts/record_demo.py first")
    hero(); github_preview(); cli_art(); provider_matrix(); robustness_art()
    print(f"Wrote social assets to {SOCIAL}")
