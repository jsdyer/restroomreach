# Restroom Reach

A public browser map for finding OpenStreetMap toilet records, inspecting accessibility tags and keeping dated evidence. Published at **https://coolcode.ca/restroomreach/**.

<!-- coolcode:guide -->
Choose a mapped city area in any of the ten provinces, including Charlottetown, Fredericton, Regina and St. John’s. See its mapped washrooms, compare wheelchair-access, changing-table and fee tags, and open the matching results on the map. Each guide shows its coverage rectangle and source date. Blank tags are unknown. The map starts with local roads, water and place names. Select a washroom to zoom in, choose Add detailed streets for finer street detail, or use Fit area to return to the region.
A weekly refresh collects all configured regions before publishing. A failed or incomplete region keeps the last good capture available.
<!-- /coolcode:guide -->

[Browse the published washroom guides by area](https://coolcode.ca/restroomreach/areas/).

## What works

- Retained extracts for Metro Vancouver/Langley, Halifax, Ottawa, Winnipeg, Edmonton, Regina, Montréal, Fredericton, Charlottetown and St. John’s. Each province has a selected city area. The city pages show the exact rectangular coverage and change with each successful refresh. These are `amenity=toilets` nodes, ways and relations, not every venue that may have a restroom.
- A map and matching list with search, wheelchair/access/fee/changing-table filters, optional street tiles, source tags and original OSM links.
- User-entered coordinates, voluntary browser geolocation, nearest-first sorting and a distance radius. Coordinates stay in the tab; no geocoding or routing server receives them.
- Download the full capture JSON or the filtered CSV; import another valid Restroom Reach receipt locally. Eight source captures are retained by default, with changed tags/location and newly present/absent object counts when geographic coverage is comparable.
- Unknown is never shown as no. Opening-hours text is preserved but is not evaluated into an “open now” promise. Approximate way/relation centres do not establish an entrance location.

## Source freshness

The first capture was downloaded **23 November 2026** from the Private.coffee Overpass instance. Its response explicitly reports an OSM database edition of **15 July 2026**. The app displays both dates. This edition is useful historical mapping evidence, but must not be treated as current availability or a current accessibility survey.

The collector queries each configured region separately and sequentially, with an identifying User-Agent, a 90-second query budget and a bounded response size. Scheduled capture runs on **Tuesdays at 08:47 UTC**. Collector/configuration changes trigger collection; other code pushes rebuild the retained copy offline. A temporary connection failure or HTTP 500/502/503/504 gets one retry after five seconds. HTTP 403/429 does not. There are no per-visitor Overpass queries or automatic endpoint failovers. A source failure, timeout, truncated response, empty region or unexpected count collapse fails the refresh and preserves the last good deployed copy.

Following repeated collection failures at the original endpoint, the four-area capture was retrieved on 28 November 2026 using the configured OpenStreetMap France Overpass endpoint. Capture metadata keeps each edition’s source URL. The collector runs one bounded GET per region and never queries the service when a visitor filters the map.

## Expand or customize

Edit [`web/config.json`](web/config.json). `regions` is the coverage watchlist; `presets` only chooses convenient local reference points. Adding a preset does not download data for a new area.

For example, append a new region and a reference point:

```json
{
  "region": {
    "id": "victoria",
    "name": "Victoria area",
    "bbox": [48.35, -123.60, 48.60, -123.20],
    "center": [48.4284, -123.3656]
  },
  "preset": {
    "name": "Victoria",
    "region": "victoria",
    "lat": 48.4284,
    "lon": -123.3656
  }
}
```

Place the `region` object inside the `regions` array and the `preset` object inside `presets`. Bounds use **south, west, north, east**. The collector accepts 1–10 regions, each below four square degrees. All ten slots are currently in use. To try another rectangle locally, replace a region and its preset, or review the collector budget before increasing the limit. These are source safeguards, not a hard-coded number of example cities. The selected capture supplies its own regions, so the map and reference-point buttons follow the area coverage of each historical edition. Optional links to municipal washroom information go in `areaGuides`, keyed by region ID, with an HTTPS `url` and a descriptive `label`. OSM supplies the mapped records.

Then push the config and run **Actions → Restroom Reach · Capture, check and publish → Run workflow → Refresh the configured OpenStreetMap regional extracts**. The default manual `refresh` checkbox is enabled. A config push also triggers collection. A successful refresh collects, tests, commits the new capture and deploys it.

Other controls:

- `sourceUrl`: an HTTPS Overpass instance permitted for your use. The configured source is the OpenStreetMap France Overpass endpoint. For larger coverage, use an appropriate dedicated service or regional dump; don't increase workload indefinitely on public instances.
- `minimumRecordsPerRegion`, `maximumRecords`, `maximumDropFraction`: reject likely partial/source-error captures. Investigate a legitimate coverage change before adjusting these.
- `retainedCaptures`: 1–52 retained files; default 8.
- `pageSize`: number of list entries at once, capped in the browser at 100. All filtered points remain on the map.
- `tileUrl` and `tileAttribution`: optional background service; default OSM raster tiles. Use a provider whose terms permit the intended traffic. Attribution must remain accurate and visible.

Local refresh and build:

```sh
python3 scripts/refresh.py
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -v
python3 scripts/build.py
```

`python3 scripts/refresh.py --input path/to/overpass.json` normalizes an already downloaded response for reproducibility. It records the response’s source edition separately from the import/capture time. No API key or registration is required.

## Regional backgrounds

All ten configured areas have a packaged reference layer. It stays under the optional detailed streets if a tile fails. The regional edition is independent of the weekly toilet captures. It includes selected roads, water, green space and place labels, with less detail in the larger Vancouver and Halifax extracts. For a different imported rectangle or a browser without gzip stream support, the finder explains how to enable street tiles or use the list.

The source is [OpenFreeMap](https://openfreemap.org/) using [© OpenMapTiles](https://openmaptiles.org/) and [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The transformed regional databases in `web/background/` are distributed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Each binary is gzip-compressed UTF-8 JSON. Road and terrain files hold shapes made of paths in rounded Web Mercator metres. Each path begins with an absolute x and y pair followed by x and y offsets from the preceding point. Labels contain priority, x, y and text. The renderer uses canvas below the points. The default build needs no network or GIS libraries.

To refresh these maps or support a newly configured region, read the dated directory in the tile URL in [OpenFreeMap TileJSON](https://tiles.openfreemap.org/planet). Use that edition in the command below. The original edition was `20261122_124456_pt`. Old upstream tiles may expire. Use a separate cache directory outside this repository. The manual preparation step requires curl and Python with GDAL's OGR bindings and Mapbox vector tile driver.

```sh
/usr/bin/python3 scripts/background.py 20261122_124456_pt ../map-cache
python3 -m unittest discover -s tests -v
python3 scripts/build.py
python3 tests/browser_smoke.py
```

Check the rendered maps at regional and neighbourhood scales. Commit the updated index and corresponding regional files together on main. Remove files for retired regions. This process reads bounded vector extracts from OpenFreeMap. It never archives OpenStreetMap raster tiles.

## Privacy and licence

Searches, coordinates, selected places and imported JSON are processed in this tab. No location or imported receipt is saved in browser storage. The browser’s geolocation permission is requested only after **Use my location** is pressed. The export contains the published extract, not the user's reference point.

The local reference map loads from CoolCode by default. Additional external street tiles are optional. Enabling them sends normal tile requests to OpenStreetMap, which receives the viewer's IP address and can infer the viewed area. Tiles are only loaded for the current viewport, are not bulk downloaded, use browser caching and retain the origin referrer. Source links contact their named service when opened. CoolCode’s shared visit counter and issue-report link use the normal site infrastructure.

Database and derived extracts: **© OpenStreetMap contributors, ODbL 1.0**. The retained JSON is distributed under that licence. Preserve attribution and licence when reusing it. Mapper usernames and user IDs are not included. Leaflet 1.9.4 is vendored under its BSD-2-Clause licence in `web/vendor/leaflet/LICENSE`.

Official source documentation:

- [OSM copyright and attribution](https://www.openstreetmap.org/copyright)
- [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)
- [Toilet tagging](https://wiki.openstreetmap.org/wiki/Tag:amenity%3Dtoilets)
- [Overpass public instances and usage policies](https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances)
- [OpenStreetMap France Overpass endpoint](https://overpass.openstreetmap.fr/api/interpreter)
- [Original Private.coffee Overpass source](https://overpass.private.coffee/)
- [OSM raster tile policy](https://operations.osmfoundation.org/policies/tiles/)
- [Leaflet](https://leafletjs.com/)

## Validation

Unit tests cover missing-vs-no accessibility, access filtering, coordinates/dateline distance, expandable coverage, source-error rejection, count-collapse safeguards, unsafe IDs, formula-safe exports and retention on failed imports. Browser CI exercises the real saved extract at a project subpath, filtering, distance presets, capture export/import, safe empty results and mobile width. Browser checks verify that all regional maps draw without outside requests, simulate failed and recovered optional street tiles and test a mismatched import. To update the homepage share image, convert the desktop browser check’s `browser-checks/regional.png` to `web/regional-example.jpg` at JPEG quality 90, retaining the attribution. The image illustrates one Metro Vancouver capture.

<!-- schedule-reliability -->
## Schedule reliability

Public GitHub repositories can have scheduled workflows disabled after 60 days of inactivity. A separate weekly [schedule guard](.github/workflows/schedule-guard.yml) calls GitHub's enable-workflow API for an explicit list of refresh workflows and itself. It can restore workflows disabled for inactivity, preserves manually disabled workflows, and runs independently of collection failures.

The separate schedule guard remains a mitigation, not a scheduling guarantee. The independent [CoolCode refresh watchdog](https://github.com/jsdyer/jsdyer.github.io/blob/main/services/refresh-watchdog/README.md) is maintained in GitHub and uses the generated workflow and freshness registry; do not maintain another target list here. Using it requires installation on a Linux server and GitHub credentials with access to this repository. A generated target does not prove that a private server has adopted it; verify the installed service's report. The guard does not collect data, create dummy commits or change source/check timestamps. Successful collection and published data freshness still need monitoring.
<!-- /schedule-reliability -->

### Regional download recovery

Each configured region is collected separately, sequentially, using a bounded Overpass GET. A timeout, connection error, or HTTP 500/502/503/504 gets one retry after five seconds. HTTP 403/429 is left for a later watchdog attempt. Every region must pass validation before the published index changes; a partial result cannot replace the previous capture. The oldest source database timestamp is retained across regional responses, separately from the capture time.

Changes to the collector or its region configuration trigger collection on push. Ordinary page edits build the retained snapshot. Scheduled and requested refreshes keep their existing behavior.

### Choosing a point on the map

Select **Pick a point on the map**, then pan with the arrow keys or drag the map under the crosshair. **Use map centre** sorts matching records by straight-line distance. The radius in the distance panel still applies. **Remove point** returns to the regular list. This control doesn't request device location. The optional detailed street tiles still share the area in view with OpenStreetMap.

Select a row or map marker to open its reported details. **Back to list** restores focus to the selected place, including its page in the results. Mapped tags don't confirm availability or current accessibility.
