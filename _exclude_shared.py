"""Keep link-only pages out of the generated sitemap without exposing drafts."""
import os
from pathlib import Path
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET

sitemap = Path(os.getenv("QUARTO_PROJECT_OUTPUT_DIR") or "_site") / "sitemap.xml"
if sitemap.exists():
    ns = "http://www.sitemaps.org/schemas/sitemap/0.9"
    ET.register_namespace("", ns)
    tree = ET.parse(sitemap)
    root = tree.getroot()
    for url in list(root):
        if urlsplit(url.findtext(f"{{{ns}}}loc", "")).path.startswith("/shared/"):
            root.remove(url)
    tree.write(sitemap, encoding="utf-8", xml_declaration=True)
