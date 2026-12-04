import gzip
import json
from pathlib import Path
import shutil
import sys
import tempfile
import xml.etree.ElementTree as ET
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from build import ROOT, build, metadata


class BuildTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        shutil.copytree(ROOT / "web", self.root / "web")
        shutil.copyfile(ROOT / "tool.json", self.root / "tool.json")
        shutil.copyfile(ROOT / "README.md", self.root / "README.md")

    def edit(self, **changes):
        tool = json.loads((self.root / "tool.json").read_text())
        tool.update(changes)
        (self.root / "tool.json").write_text(json.dumps(tool))

    def test_build_is_scoped_to_web_and_escapes_metadata(self):
        (self.root / "private.txt").write_text("must not publish")
        self.edit(title='<img src=x onerror="bad()">')
        build(self.root)
        page = (self.root / "dist/index.html").read_text()
        self.assertIn('&lt;img', page)
        self.assertNotIn('<img', page)
        self.assertNotIn('{{', page)
        self.assertIn('href="./style.css?', page)
        self.assertFalse((self.root / "dist/private.txt").exists())
        self.assertTrue((self.root / "dist/.nojekyll").exists())

    def test_reporting_is_scoped_to_initialized_coolcode_tools(self):
        for owner, slug, enabled in [
            ("jsdyer", "coolcode-tool-template", False),
            ("another-owner", "my-tool", False),
            ("jsdyer", "my-tool", True),
        ]:
            with self.subTest(owner=owner, slug=slug):
                self.edit(id=slug, url=f"/{slug}/", source=f"https://github.com/{owner}/{slug}")
                build(self.root)
                page = (self.root / "dist/index.html").read_text()
                self.assertEqual('/assets/tool-metrics.js' in page, enabled)
                self.assertEqual(f'https://coolcode.ca/report/?tool={slug}' in page, enabled)
                self.assertNotIn("{{", page)

    def test_area_sitemap_and_guides_follow_captured_regions(self):
        build(self.root)
        output = self.root / "dist"
        capture_index = json.loads((output / "data/index.json").read_text())
        capture = json.loads((output / "data" / capture_index["captures"][0]["file"]).read_text())
        ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
        actual = {entry.text for entry in ET.parse(output / "sitemap.xml").findall("s:url/s:loc", ns)}
        base = "https://coolcode.ca/restroomreach/areas/"
        expected = {base}
        for region in capture["regions"]:
            key = region["id"]
            expected.add(f"{base}{key}/")
            page = (output / "areas" / key / "index.html").read_text()
            self.assertIn(f'<meta property="og:url" content="{base}{key}/">', page)
            records = [r for r in capture["records"] if key in r["regions"]]
            unknown = sum(not r["tags"].get("wheelchair") for r in records)
            self.assertIn(f"?region={key}&amp;wheelchair=unknown#explore", page)
            self.assertIn(f"Unrecorded ({unknown:,})", page)
            self.assertIn(f"Open all {len(records):,} places", page)
        self.assertEqual(actual, expected)

    def test_local_maps_cover_all_configured_areas(self):
        web = self.root / 'web'
        config = json.loads((web/'config.json').read_text())
        folder = web/'background'
        index = json.loads((folder/'index.json').read_text())
        self.assertRegex(index['edition'], r'^\d{8}_\d{6}_pt$')
        self.assertEqual(index['regions'], {r['id']:r['bbox'] for r in config['regions']})
        for key in index['regions']:
            data = json.loads(gzip.decompress((folder/(key+'-roads.bin')).read_bytes()))
            terrain = json.loads(gzip.decompress((folder/(key+'-terrain.bin')).read_bytes()))
            data['layers'].update(terrain['layers'])
            self.assertTrue(data['labels'])
            self.assertTrue(data['layers']['road'])
            for shapes in data['layers'].values():
                self.assertTrue(all(len(path)%2==0 and len(path)>=4 for shape in shapes for path in shape))

    def test_url_matches_tool_id(self):
        self.edit(url="/different/")
        with self.assertRaises(ValueError): metadata(self.root)

    def test_requires_a_source_sentence_and_a_guide_note(self):
        (self.root / "README.md").write_text("# A tool")
        with self.assertRaisesRegex(ValueError, "README note"):
            metadata(self.root)
        self.edit(data_info={"mode": "local", "detail": ""})
        with self.assertRaisesRegex(ValueError, "homepage card"):
            metadata(self.root)

    def test_browser_access_is_explicit(self):
        self.edit(access="install")
        with self.assertRaisesRegex(ValueError, "immediately usable"):
            metadata(self.root)

    def test_failed_build_keeps_existing_output(self):
        build(self.root)
        existing = (self.root / "dist/index.html").read_bytes()
        self.edit(source="javascript:bad()")
        with self.assertRaises(ValueError): build(self.root)
        self.assertEqual((self.root / "dist/index.html").read_bytes(), existing)


if __name__ == "__main__": unittest.main()
