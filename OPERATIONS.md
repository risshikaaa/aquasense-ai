# AquaSense AI • Bengaluru edition

## Campus simulation

The home page runs a local campus simulation. Run peak demand, then a
residence leak, then three leaks. Select each branch to compare the flow
and pressure readings. The shaded interval covers minutes 10 through 14.
Reset returns to the baseline. The demonstration uses fixed seeds for
repeatability and does not write to the operations database.

The model in simulation.py trains on 1,800 generated events and evaluates
1,000 separate events with higher noise. The model sees inlet minus outlet
flow and pressure drop adjusted for demand. It receives neither scenario
names nor branch IDs. Three consecutive positive readings flag the section
between a pair of meters. Missing readings interrupt the decision.
This assumes independent branches without intermediate withdrawals.
The display extrapolates the last three minutes of flagged loss over a day
assuming complete repair. Scores and service weights are illustrative.
Model results and How scoring works explain the calculations.

The optional Bengaluru map at /map and the L-Town benchmark at /benchmark
have separate datasets and scoring methods. The archived data, work orders,
and rebuild instructions below apply to those tools.

## Windows and VS Code

1. Extract the whole ZIP to a writable folder, for example C:\Projects\AquaSenseBLR. Use 64-bit Python 3.12. Open the folder containing app.py in VS Code.
2. Double-click **START.bat** or run `.\START.bat` in the VS Code terminal. The first launch installs Python packages into .venv and needs internet. Later launches use the same environment. Keep the terminal open.
3. The server opens [http://127.0.0.1:5000](http://127.0.0.1:5000). Stop it with Ctrl+C. The server listens only on this laptop. No accounts, Git, database installation, external JavaScript or paid services are needed.

**To run the entire pipeline yourself**, stop the app, double-click **REBUILD.bat**, let it clean and align the original files, train the model, rebuild the database and run the tests, then use START.bat. The first launch generates the model and benchmark archive from the included raw files. You can run REBUILD.bat on a fresh extraction before starting the server.

### Manual commands

Run these from the project folder in the VS Code terminal. If your system uses python instead of py, use python -m venv .venv on the first line.

```bat
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app.py --open
```

Use `.\.venv\Scripts\python.exe app.py --port 5050 --open` if 5000 is occupied. For manual rebuilding and testing, use `.\.venv\Scripts\python.exe build.py` followed by `.\.venv\Scripts\python.exe -m unittest discover -s tests -v`. Only load a trusted model file. To regenerate it locally, use REBUILD.bat. Keep the supplied raw files unchanged.

## Bengaluru map

The Bengaluru map at /map shows historical city lines. Click **Inspection priorities** to see the highest priorities, location, date and score. **Report leak** records a current Bengaluru observation without a CSV. Select **Reports** for public sources through December 2026. Read [CITY.md](CITY.md) for the full city data provenance, assumptions, scoring and endpoints.

## Separate Sensor AI benchmark

The rest of this file covers the simulated L-Town benchmark under **Sensor AI** at /benchmark. Its pipes and trained model are independent of the Bengaluru map.

1. The first time you open Sensor AI it loads an archived four-leak incident on 15 March 2018 at 22:15. The order is p673, p461, p257, then p427. The rate on p673 is 28.40 m³/h. The combined recorded rate is 55.71 m³/h. Use **How to use AquaSense** at the bottom to return here.
2. Turn on the bell for sound, then choose **Replay onset**. It jumps to 15 minutes before the first emergency reading for that incident. In this case it pauses on 5 March at 15:45 when p673 enters the queue. The regular play button advances one five-minute reading at a time. The queue updates and pauses for a newly detected emergency.
3. Select **Locate pipe** or a row. See the endpoints, a close-up of the section, rate, duration and priority. **Show on network** keeps that location centred. Use the fit button to zoom out. Search works for any L-Town ID. Select any point on the trend to inspect that reading.
4. Choose **Create work order**, then **Work orders** to add notes, start or close the inspection. The archive preserves the measurements. Closing an inspection does not change past readings.
5. **Compare with AI** estimates the largest individual leak from sensors alone. The list becomes an inspection order for a single suspected incident. Open **Sensor evidence** to see why those pipes were selected. In the opening case the field of candidates includes p673, but the first pipe by distance is p155. There is no claim of an exact model match. January–June 2018 was used for training.

## For a new leak, including 2026

Choose **Report leak**. Search for the pipe or select it on the map and open the report form. Use the real observation date. Choose what you saw. Enter the rate only if measured. An unknown rate stays blank. Save the report to create an order and put it in the field queue.

Use **Work orders → Update leak severity** if it worsens. Mark the inspection **In progress** or **Closed**. Closing a field report clears it from the active list and preserves its history. Reopen a closed order if needed. One open field report per pipe prevents duplicate alerts.

The calendar lets you switch years. The bundled L-Town benchmark is simulated. It has 105,120 five-minute readings per year in 2018 and 2019. Only 2018 has trusted pipe records. The 2019 leakage file in the mirror differed from the published checksum, so this build excludes it. Its four sensor tables were checked for format, range and time alignment and are available for estimates only. No readings are supplied for 2020–2026. These years accept field reports and compatible sensor files. Use **All open field reports** to avoid filtering out an older unresolved leak.

## How priority works

| Level | Rate in m³/h | Minimum level for an observation | Score |
|---|---|---|---|
| Emergency | 20 or more | Burst | 76–100 |
| High | 12 to under 20 | Heavy leak | 51–75 |
| Medium | 6 to under 12 | Steady leak | 26–50 |
| Low | Under 6 | Seepage | 1–25 |

The higher tier from flow or observation wins. Inside that tier, start at the bottom of its score range. Add up to 15 points for the rate within the tier (the emergency component saturates at 35 m³/h), 6 for duration up to one day and 3 for up to six neighbouring links. Missing rates contribute zero. The combined addition is rounded. Sort descending by score, then by rate. These are editable project rules in topology.py. They need local calibration before any operational use. Local connectivity is a proxy for impact. The dataset has no customer addresses or service criticality.

Sensor AI alerts when the estimated largest leak exceeds 15 m³/h. At 20 m³/h it becomes an emergency. Smaller leaks can be missed. It estimates one peak, so the search list ranks candidate pipes by network distance from the strongest pressure deficit, then by connectivity. A candidate does not get its own copy of the estimated water loss. Each five-minute volume in m³ equals the rate divided by 12. The chart integrates rates over available samples. The dominant pipe may change. Only a follow-up measurement can establish savings.

## Optional instrument connection

Skip this section for a single field report. For automatic analysis choose the data source button, then **Advanced · Add sensor measurements**. Download the blank CSV. **See current readings** exports the latest available window for the selected time with matching headers. Existing benchmark extracts retain their simulated origin.

Use UTF-8, comma or semicolon separators, one header and one complete row per five minutes. Name a new batch series once. To append, reuse its name and start exactly five minutes after the last reading. Use a new name after a gap. Maximum 50,000 rows and 24 MB per batch. The server sorts, removes exact duplicates and rejects conflicting or incomplete measurements before saving anything.

| Field | Input |
|---|---|
| Timestamp | YYYY-MM-DD HH:MM:SS at five-minute boundaries, seconds 00. Keep one time convention. No offset conversion. |
| p227, p235 | Reservoir inlet rates in m³/h, 0–350 each |
| PUMP_1 | Internal transfer in m³/h, 0–100. Excluded from total inflow. |
| T1 | Tank water level in metres, 0–4 |
| demand_lph | Sum of the 82 metered demands in litres per hour, 0–300000 |
| 33 n-prefixed columns | Individual node pressure heads in metres, 0–120. Use the exact template names. |

These bounds protect input quality for this layout. Other networks require their own graph, calibration, schema and training data. No utility connection or physical sensors are bundled. A local device gateway can send readings to the JSON endpoint. The open dashboard checks every five seconds for changes while idle. When viewing the latest imported reading, it follows new rows. Visual alerts and the optional chime run in this browser tab. Dialogs and replay pause polling. No background notification service, automatic dispatch or valve control is included.

## Local HTTP interface

Reading timestamps in queries and responses use integer seconds since 1970-01-01. Clock values are represented as UTC to preserve their display. The report form uses the laptop’s local date and time. Task creation and update timestamps use ISO UTC. Sensor input rows use the text timestamp above. Errors contain an error string. Invalid content returns 400, an unknown route 404, duplicate open work 409 and too large a body 413.

| Method and path | Contract |
|---|---|
| GET /api/graph | Nodes and links keyed by native asset ID, coordinates, connectivity, dimensions and sensor flags |
| GET /api/sources | Source IDs, names, first and last timestamps and reading counts. Both archive years use source 0, with separate time ranges. |
| GET /api/snapshot?feed=0&t=1546300500&mode=recorded | Current rates, priority, pressure, series, history and any inspection path. Use mode=ai for inference. |
| GET /api/events?feed=0&mode=ai | Start, finish, peak rate, peak time (at), first emergency time (alarm) and litres for each interval |
| GET /api/template.csv | Empty input CSV with required headers |
| GET /api/clean.csv?feed=0&t=1546300500&count=288 | Clean sensor rows ending at t. Count may be 1–50000. Targets excluded. |
| POST /api/ingest | Multipart name and file, or JSON with name and rows. Each row must match the template. Returns 201, id, inserted count, last time, latest estimate, alert and duration. |
| GET /api/updates | Latest time and estimated rate per imported series plus last task change |
| GET /api/reports | Field reports with priorities and statuses. Filter out Closed for active work. |
| POST /api/reports | JSON with asset, observed (YYYY-MM-DDTHH:MM), observation (Seepage, Steady leak, Heavy leak or Burst), optional rate in m³/h and notes. Creates a field order. |
| PATCH /api/reports/1 | Same fields, preserving the original asset and time. Updates an open field observation. |
| GET /api/orders | Persistent work orders including source, time, asset, notes and status |
| POST /api/orders | JSON containing feed, mode, t, asset, notes. Returns the new id. One open order per feed and asset. |
| PATCH /api/orders/1 | JSON containing status and notes. Status is Open, In progress or Closed. Notes limit is 1,000 characters. |

For a gateway that has already produced a new five-minute CSV, this PowerShell example sends its readings to the running Flask app. Replace the path and name as needed.

```powershell
$rows = @(Import-Csv -Path ".\incoming.csv")
$body = @{name="Station A"; rows=$rows} | ConvertTo-Json -Depth 4
Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/ingest" -Method Post -ContentType "application/json" -Body $body
```

## Project files

- build.py verifies packaged SHA-256 hashes, parses semicolon CSVs and decimal commas, checks the complete grid, sums the 82 demand channels and writes the cleaned readings to data/archive.sqlite. Original readings are preserved. Targets are separate from the sensor features.
- core.py learns expected pressure from training observations with peak leakage at most 10 m³/h. A random forest estimates the peak leakage rate using current and trailing pressure deviations, demand and flow. Training uses January–June 2018. Early archive readings are in-sample. The threshold and location heuristic were developed using this benchmark. Validate before field decisions.
- topology.py builds the network from the EPANET file. An alert needs at least three readings for localisation. It checks the two largest positive average pressure deficits over up to an hour. The strongest must reach 3 reference standard deviations and the second 1.5. A search path must be at most 1 km along open pipes without intervening pressure meters, pumps or valves. Dashed branches allow a 25% extra travel margin. This is a heuristic inspection route, not a hydraulic proof. When only one strong meter is usable, a fallback searches up to 150 m of connected pipe length from it. If an adjacent valve exists, candidates on its opposite side are marked separately. The valve contributes no length. Its status and the flow direction are unknown. A minimum of three readings and a deficit of at least three reference deviations are required. Without that evidence the alert stays unlocated.
- analysis_service.py supplies the selected evidence, volume and history. A five-minute bin contributes rate / 12 m³. Recorded totals aggregate the labelled links. AI volume integrates the estimated peak rate across time, which can come from different pipes. These are distinct quantities.
- storage.py validates incoming data. data/operations.sqlite is created on first launch for imported readings and work orders. Stop Flask before backing up this file. Rebuilding the archive preserves it.
- field.py handles field reports and polling. app.py serves the interface and REST API. static/ contains the HTML, CSS, graph and dashboard scripts. tests/ contains the integration tests.

## Data credits

2018 data and 2019 sensor tables from Vrachimis et al., [Dataset of BattLeDIM](https://doi.org/10.5281/zenodo.4017659), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The project credits the [Kaggle mirror](https://www.kaggle.com/datasets/larserikrisholm/battledim) for the five 2018 files. See data/SHA256SUMS for local integrity checks. The application derives cleaned readings, estimates and visualisations. Network geometry and attributes come from [KIOS Research, L-Town v1.2](https://github.com/KIOS-Research/BattLeDIM/blob/master/Scoring%20Algorithm/competition_data/L-TOWN.inp). The file matches the repository SHA-256 pointer. Credits do not imply endorsement.

The four 2019 sensor tables came from the same mirror. DM Sans is bundled under the SIL Open Font License in static/OFL.txt.
