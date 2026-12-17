# Bengaluru map and inspection queue

From the simulation, open [City map](http://127.0.0.1:5000/map). Use [Inspection priorities](http://127.0.0.1:5000/priorities) to filter the queue, open a location or track a visit. [Reports](http://127.0.0.1:5000/reports) shows source links and dates. [Sensor AI](http://127.0.0.1:5000/benchmark) opens the separate L-Town system. Port 5000 is the default.

## Reading the map

- Teal lines follow 378 historic water-supply traces. BLR-001 to BLR-378 identify features in file order. The IDs belong to AquaSense. The archive contains long routes and a few very short map fragments. Some lines may have moved or been replaced since 2014. A drawn crossing need not be a hydraulic junction.
- Choose a numbered pin to see a section. Click a line to file a local observation at your chosen point. Selecting an ID in the form without clicking uses the midpoint, which is labelled. A street or landmark is required for a field report. Search supports IDs, road names and ward names.
- The orange highlight follows the selected line. Purple marks approximate area references. GPS links open OpenStreetMap at a point on the historical line. Positions and map-derived lengths are for orientation only. Use current utility records and site checks to establish the actual asset.
- The map works offline after the Python packages are installed. Layers offers optional online street tiles. Turning them on sends ordinary tile requests for the visible geographic area to OpenStreetMap. A missing tile restores the offline layer.
- The map uses 2022 reference wards and a 2026 road extract. These are separate vintages. Newer developments and narrow roads may lack coverage. A line near a report may belong to a different service area.

## Which pipe should we inspect first?

Field reports come first, across all publication years. Emergency is reserved for a field burst or measured loss at or above 20 m³/h. A high preventive score alone never triggers it. When the browser is open, the city page refreshes changes about every six seconds, except while a form is open or a filter is being edited. Click the bell to allow browser audio on the current page. No automatic dispatch, external notifications or valve control takes place.

The field score starts at 1 for seepage, 26 for a steady leak, 51 for a heavy leak or 76 for a burst. Measured rates of 6, 12 and 20 m³/h raise the minimum band. The more urgent indicator wins. A rate can add up to 16 points within the band, with an upper cap of 35 m³/h in the emergency band. Elapsed time adds up to 8 points over one day. An unknown rate stays blank. These settings are hackathon assumptions requiring utility calibration.

Preventive suggestions use a separate, transparent screening method. The score is an ordering index out of 100. It is neither a leak probability nor a prediction from L-Town. Publication dates refer to selected articles. A previous repair may already have resolved the issue. Reporting frequency varies between areas.

1. The 19 entries in data/city/evidence.csv span 2018–2026. Ten were published in 2026 through 7 December. Each entry links to its source. Several describe completed work, broader supply events or background. The selection is incomplete. No continuous Bengaluru sensor series or live BWSSB incident feed is connected.
2. Choose an area reference using a representative point inside a named ward, or the midpoint of the longest matching road segment from the offline road layer. This may be hundreds of metres or more from the incident. Select the closest archived line within 1.5 km as a possible starting point for verification. Exclude known incompatible cases such as the later Stage V line, sites outside the network and records without enough local detail. Eight 2026 reports have a candidate. Two have none.
3. Add up to 40 points for reported impact (quality concern 40, supply interruption 36, burst 34, damage 30, leak 20). Add 25, 18, 12 or 5 for recency within 90, 180, 365 or more days of 16 December 2026. Add 20 if the outcome needs verification, 10 for planned repair or 0 for reported repair. Add 15, 10 or 5 for a map gap within 250, 750 or 1,500 metres. High starts at 75 and medium at 50. The fixed snapshot date keeps comparisons reproducible.
4. A clean install places BLR-148 first for a preventive check. A 6 October 2026 report described a water quality concern in Shantinagar. Its cause was uncertain. The point near BTS Main Road is about 377 m from the ward reference. The suggested line scores 40 + 25 + 20 + 10 = 95. The article never identifies BLR-148. A site visit must verify the line and the current condition.
5. Start an inspection to save crew and notes. A confirmed observation belongs in its own field report. Closing a task removes it from the active list. The Closed tab retains it. The queue ranks cases, so two reports may reference the same line. Overlapping markers show the higher rank. The CSV includes both active and closed cases for the publication year plus all field reports.

## Data and software

- Water geometry comes from [OpenBangalore's BWSSB archive](https://github.com/openbangalore/bwssb/blob/c83cbb5c3210ee120d126ad24293883270a573d4/scraped/CWSS_water_pipes_kml.kml), March 2014. Original names and coordinates supply the line layer. The repository readme identifies BWSSB and does not specify a redistribution licence. Check reuse terms before wider release.
- [DataMeet and KSRSAC](https://github.com/datameet/Municipal_Spatial_Data/tree/master/Bangalore) supplied the 243 reference wards. The simplified boundaries and representative points retain [CC BY-SA 2.5 India](https://creativecommons.org/licenses/by-sa/2.5/in/).
- [Major road extract](https://github.com/saifimd1234/emission-inventory-dashboard/blob/main/public/data/bengaluru-roads.json) dated 27 September 2026, © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The road database and road-derived labels are available here under ODbL. Leaflet 1.9.4 and DM Sans are bundled with their licence files.
- The source URLs in the CSV identify the individual articles. Summaries are written for this project. Report location, map matching, scoring and short IDs are AquaSense additions. There is no affiliation with BWSSB.
- All prepared city layers are included. For an optional rebuild use the supplied raw data with Python 3.12, Shapely 2.2 and pyproj 3.8. Run python prepare_city.py and restart Flask. Source order determines case and line references. Keep it fixed for an existing database. The regular Windows rebuild updates only the benchmark.
- For a backup stop the app and copy data/operations.sqlite. City jobs have their own table. If upgrading from the previous Operations edition, copy your existing operations.sqlite to the new data folder before the first start, keeping the original safe. The older orders remain in Sensor AI.

## City API

| Request | Content |
|---|---|
| GET /api/city | Reports, ranked suggestions, local jobs, score components, reference date, India time |
| GET /api/city/export.csv?year=2026 | Status and location export. Use all to include every publication year. |
| POST /api/city/jobs | For a preventive inspection use origin (one-based article index), optional crew and notes. For a field observation send line, landmark, observed (YYYY-MM-DDTHH:MM in IST), condition (Seepage, Steady leak, Heavy leak or Burst), optional site [latitude, longitude], rate in m³/h, crew and notes. The point must be within 15 m of the selected line and is snapped to it. |
| PATCH /api/city/jobs/1 | Status Open, Inspecting or Closed, optional crew and notes. Use nonempty notes when closing. Field jobs can also update condition and rate. |

Each line permits one open field case. Each public item permits one preventive task. Invalid data returns 400 and duplicate tasks return 409. The Flask server listens only on the local computer.
