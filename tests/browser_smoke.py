"""Exercise the built starter at a project subpath in Chromium."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import shutil
import tempfile
import threading
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    screenshots = ROOT / "browser-checks"
    screenshots.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as temporary:
        shutil.copytree(ROOT / "dist", Path(temporary) / "example-tool")
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=temporary))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch()
                page = browser.new_page(viewport={"width": 1280, "height": 1000})
                errors = []
                requests = []
                tiles_ok = False
                def handle(route):
                    url = route.request.url
                    if 'tile.openstreetmap.org/' in url:
                        requests.append(url)
                        if tiles_ok:
                            return route.fulfill(content_type='image/svg+xml', body='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="white"/></svg>')
                        return route.abort()
                    if '/assets/tool-metrics.js' in url or not url.startswith('http://127.0.0.1:'):
                        return route.abort()
                    return route.continue_()
                page.route('**/*', handle)
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(f"http://127.0.0.1:{server.server_port}/example-tool/")
                expect(page.locator("#coverage")).to_contain_text("mapped toilets")
                expect(page.locator("#results button").first).to_be_visible()
                expect(page.locator("#background-status")).to_contain_text("Local map")
                assert not requests
                assert page.locator("#map .leaflet-tile-pane img").count() == 0
                canvas = page.locator(".leaflet-local-map-pane canvas")
                # Look for actual water, road or park pixels on the underlying map.
                painted = """c => {
                    const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
                    let coloured=0;
                    for(let i=0;i<pixels.length;i+=4) if(pixels[i+3] && pixels[i]!==246) coloured++;
                    return coloured>1000;
                }"""
                assert canvas.evaluate(painted)
                page.locator("#map").screenshot(path=str(screenshots / "regional.png"))
                page.locator("#tiles").check()
                expect(page.locator("#retry-map")).to_be_visible()
                assert requests and canvas.evaluate(painted)
                expect(page.locator("#background-status")).to_contain_text("failed")
                tiles_ok = True
                page.locator("#retry-map").click()
                expect(page.locator(".leaflet-tile-loaded").first).to_be_visible()
                expect(page.locator("#retry-map")).to_be_hidden()
                page.locator("#tiles").uncheck()
                expect(page.locator("#map .leaflet-tile-pane img")).to_have_count(0)
                assert canvas.evaluate(painted)
                for area in json.loads((ROOT/'web/config.json').read_text())['regions']:
                    page.locator('#region').select_option(area['id'])
                    expect(page.locator('#background-status')).to_contain_text('Local map')
                    assert canvas.evaluate(painted), area['id']
                page.locator('#fit-area').click()
                page.get_by_role("link", name="Central Regina, Saskatchewan", exact=True).click()
                expect(page.get_by_role("heading", level=1)).to_contain_text("Central Regina")
                expect(page.get_by_role("link", name="City of Regina’s city-centre public washroom list")).to_be_visible()
                page.get_by_role("link", name="Open all", exact=False).click()
                expect(page.locator("#region")).to_have_value("regina")
                expect(page.locator("#results button").first).to_be_visible()
                page.goto(f"http://127.0.0.1:{server.server_port}/example-tool/")
                page.get_by_role("link", name="Central Ottawa, Ontario", exact=True).click()
                expect(page.get_by_role("heading", level=1)).to_contain_text("Central Ottawa")
                page.get_by_role("link", name="Mapped accessible", exact=False).click()
                expect(page.locator("#region")).to_have_value("ottawa")
                expect(page.locator("#wheelchair")).to_have_value("yes")
                page.locator("#reset").click()
                page.get_by_label("Region", exact=True).select_option("halifax")
                expect(page.get_by_label("Region", exact=True)).to_have_value("halifax")
                page.get_by_label("Wheelchair", exact=True).select_option("yes")
                expect(page.locator("#results button").first).to_contain_text("Yes — mapped accessible")
                page.locator("#reset").click()
                page.locator("#query").fill("this-name-does-not-exist-93847")
                expect(page.locator("#empty")).to_be_visible()
                page.locator("#query").fill('<img src=x onerror="alert(1)">')
                assert page.locator("#results img").count() == 0
                page.locator("#reset").click()
                page.locator("#aim").click()
                expect(page.locator("#target")).to_be_visible()
                page.locator("#place-point").click()
                expect(page.locator("#places")).to_be_focused()
                expect(page.locator("#results .place").first).to_contain_text("straight-line")
                page.locator("#results .place").first.click()
                expect(page.locator("#record")).to_be_focused()
                page.locator("#return").click()
                expect(page.locator("#results .place").first).to_be_focused()
                page.locator("#remove-point").click()
                expect(page.locator("#results .distance")).to_have_count(0)
                page.get_by_text("Sort by distance from a point", exact=True).click()
                expect(page.get_by_label("Latitude", exact=True)).to_be_visible()
                expect(page.get_by_label("Longitude", exact=True)).to_be_visible()
                page.get_by_role("button", name="Halifax", exact=True).click()
                expect(page.locator("#region")).to_have_value("halifax")
                expect(page.locator("#status")).to_contain_text("straight-line distance")
                page.locator("#results button").first.click()
                expect(page.locator("#detail-title")).not_to_have_text("Select a mapped place")
                expect(page.locator("#detail-tags")).to_contain_text("OSM object last edited")
                with page.expect_download() as download_info:
                    page.locator("#save").click()
                path=download_info.value.path()
                page.locator("#import").set_input_files(path)
                expect(page.locator("#status")).to_contain_text("Imported receipt loaded")
                page.screenshot(path=str(screenshots / "desktop.png"), full_page=True)
                page.set_viewport_size({"width": 390, "height": 844})
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                page.screenshot(path=str(screenshots / "mobile.png"), full_page=True)
                historical = json.loads(path.read_text())
                historical["regions"] = [r for r in historical["regions"] if r["id"] == "halifax"]
                historical["records"] = [r for r in historical["records"] if "halifax" in r["regions"]]
                historical_path = Path(temporary) / "halifax-only.json"
                historical_path.write_text(json.dumps(historical))
                page.locator("#import").set_input_files(historical_path)
                expect(page.locator("#region option")).to_have_count(1)
                expect(page.get_by_role("button", name="Halifax", exact=True)).to_be_visible()
                assert page.get_by_role("button", name="Victoria Park, Regina", exact=True).count() == 0
                historical["regions"][0]["bbox"][0] -= .02
                historical_path.write_text(json.dumps(historical))
                page.locator("#import").set_input_files(historical_path)
                expect(page.locator("#background-status")).to_contain_text("unavailable")
                assert not canvas.evaluate(painted)
                expect(page.locator("#results button").first).to_be_visible()
                assert not errors, errors
                browser.close()
            print("Browser checks passed: retained records, filters, local distance, import/export and mobile layout")
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
