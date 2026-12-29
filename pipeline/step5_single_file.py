"""STEP 5 (optional): pack the whole map into one HTML file you can open or send anywhere.

Run:  python pipeline/step5_single_file.py  ->  dist/ameroptica-texas.html
"""
import re

from config import ROOT

web = ROOT / "web"
page = (web / "index.html").read_text(encoding="utf-8")
page = re.sub(r'<link rel="stylesheet" href="([^"]+)">',
              lambda m: "<style>\n" + (web / m[1]).read_text(encoding="utf-8") + "</style>", page)
page = re.sub(r'<script src="([^"]+)"></script>',
              lambda m: "<script>\n" + (web / m[1]).read_text(encoding="utf-8").replace("</script", "<\\/script") + "</script>", page)
out = ROOT / "dist" / "ameroptica-texas.html"
out.parent.mkdir(exist_ok=True)
out.write_text(page, encoding="utf-8")
print(out, f"{out.stat().st_size / 1e6:.1f} MB")
