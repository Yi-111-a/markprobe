#!/usr/bin/env python3
"""Record deterministic MarkProbe screenshots and a demo GIF without network access."""
from __future__ import annotations

import base64
import json
import subprocess
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / "assets" / "demo"
PUBLIC = ROOT / "dist" / "apps" / "portable" / "public"


def main() -> None:
    DEMO.mkdir(parents=True, exist_ok=True)
    subprocess.run(["node", "scripts/build-portable.mjs"], cwd=ROOT, check=True)
    demo_text = "This is a safe MarkProbe demo. The word e\u200Bvidence contains an invisible zero-width character. A second signal appears here:\u2066controlled\u2069. These characters do not prove AI authorship; the scanner reports them only as metadata evidence."
    report = json.loads(subprocess.check_output([
        "node", "dist/packages/cli/src/index.js", "scan", "--text", demo_text,
        "--offline", "--json"
    ], cwd=ROOT, text=True))
    providers = [
        {"id":"c2pa","name":"C2PA Content Credentials","method":"Cryptographically signed provenance","detectionStatus":"optional","configured":False,"evidenceClass":"cryptographic"},
        {"id":"synthid.local","name":"Local SynthID Text","method":"Known-key statistical text watermark","detectionStatus":"optional","configured":False,"evidenceClass":"keyed_watermark"},
        {"id":"anthropic.claude","name":"Claude text watermark","method":"Anthropic keyed statistical watermark","detectionStatus":"pending","configured":False,"evidenceClass":"keyed_watermark"},
        {"id":"metadata","name":"Metadata and container signals","method":"EXIF, PNG, PDF, SVG and media tags","detectionStatus":"available","configured":True,"evidenceClass":"metadata"},
        {"id":"unicode","name":"Invisible Unicode inspector","method":"Zero-width, bidi and variation-selector signals","detectionStatus":"available","configured":True,"evidenceClass":"metadata"}
    ]
    html = (PUBLIC / "index.html").read_text(encoding="utf-8")
    css = (PUBLIC / "styles.css").read_text(encoding="utf-8")
    app_js = (PUBLIC / "app.js").read_text(encoding="utf-8")
    logo = "data:image/svg+xml;base64," + base64.b64encode((PUBLIC / "logo.svg").read_bytes()).decode()
    html = html.replace('<link rel="stylesheet" href="/styles.css">', f"<style>{css}</style>")
    html = html.replace('<script src="/app.js" defer></script>', "")
    html = html.replace('/logo.svg', logo)
    mock = f"""<script>
const __report = {json.dumps(report)};
const __providers = {json.dumps(providers)};
window.fetch = async function(url) {{
  const target = String(url);
  let payload;
  if (target.includes('/api/providers')) payload = {{providers: __providers}};
  else if (target.includes('/api/scan/')) payload = __report;
  else if (target.includes('/api/report')) payload = __report;
  else return new Response(JSON.stringify({{error:'not found'}}), {{status:404, headers:{{'content-type':'application/json'}}}});
  return new Response(JSON.stringify(payload), {{status:200, headers:{{'content-type':'application/json'}}}});
}};
</script>"""
    html = html.replace("</body>", mock + f"<script>{app_js}</script></body>")

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=True,
            executable_path="/usr/bin/chromium",
            args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
        )
        page = browser.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        page.set_content(html, wait_until="load")
        page.wait_for_timeout(350)
        page.screenshot(path=str(DEMO / "01-hero.png"))

        page.locator("#scanner").scroll_into_view_if_needed()
        page.locator("#load-demo").click()
        page.wait_for_timeout(180)
        page.screenshot(path=str(DEMO / "02-input.png"))

        page.locator("#scan-button").click()
        page.wait_for_selector("#result-panel:not([hidden])", timeout=10_000)
        page.wait_for_timeout(450)
        page.locator("#result-panel").scroll_into_view_if_needed()
        page.screenshot(path=str(DEMO / "03-result.png"))

        first_card = page.locator(".evidence-card button").first
        first_card.click()
        page.wait_for_timeout(180)
        page.screenshot(path=str(DEMO / "04-evidence.png"))

        page.locator("#observatory").scroll_into_view_if_needed()
        page.wait_for_timeout(180)
        page.screenshot(path=str(DEMO / "05-observatory.png"))
        browser.close()

    images = [Image.open(DEMO / name).convert("RGB") for name in [
        "01-hero.png", "02-input.png", "03-result.png", "04-evidence.png", "05-observatory.png", "01-hero.png"
    ]]
    images = [image.resize((960, 600), Image.Resampling.LANCZOS) for image in images]
    frames = crossfade(images, hold=8, transition=3)
    palette_frames = [frame.quantize(colors=96, method=Image.Quantize.MEDIANCUT) for frame in frames]
    palette_frames[0].save(
        DEMO / "markprobe-demo.gif",
        save_all=True,
        append_images=palette_frames[1:],
        duration=110,
        loop=0,
        optimize=True,
        disposal=2,
    )
    (DEMO / "markprobe-preview.png").write_bytes((DEMO / "03-result.png").read_bytes())
    print(f"Wrote {DEMO / 'markprobe-demo.gif'}")
    print(f"Wrote {DEMO / 'markprobe-preview.png'}")


def crossfade(images: list[Image.Image], hold: int, transition: int) -> list[Image.Image]:
    frames: list[Image.Image] = []
    for index, image in enumerate(images):
        frames.extend([image.copy() for _ in range(hold)])
        if index + 1 < len(images):
            target = images[index + 1]
            for step in range(1, transition + 1):
                frames.append(Image.blend(image, target, step / (transition + 1)))
    return frames


if __name__ == "__main__":
    main()
