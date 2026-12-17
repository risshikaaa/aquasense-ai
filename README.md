# AquaSense AI

A water leak detection and inspection planning prototype for Code4Climate. Try a leak on a simulated campus, replay a recorded benchmark incident and explore where a crew could investigate a Bengaluru report.

## Launch the prototype

Use **64-bit Python 3.12** and a writable folder. Download **Code → Download ZIP** and extract the whole folder, or clone the repository.

**Windows** — double-click **START.bat** in the folder containing app.py. The first launch installs the pinned packages, checks the input files, trains the L-Town model and builds its database. Leave the terminal open while the app runs. The browser opens [localhost on port 5000](http://127.0.0.1:5000/). Stop the server with Ctrl+C.

**macOS or Linux** — run these commands in a terminal with Git and Python 3.12 installed. If you extracted the ZIP, open a terminal in the project folder and skip the first two lines.

```sh
git clone https://github.com/risshikaaa/aquasense-ai.git
cd aquasense-ai
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python app.py --open
```

The first package installation needs internet access. Raw benchmark files, map layers, fonts and scripts are bundled. External articles and optional online street tiles require a connection. If port 5000 is busy, run `python app.py --port 5081 --open` in the activated environment. On Windows use `.venv\Scripts\python.exe` in place of `python` after setup.

## Walkthrough for judges

| Screen | Try this | What to look for |
| --- | --- | --- |
| [Campus](http://127.0.0.1:5000/) | Run Peak demand, Residence leak, Three leaks and Missing reading | Compare the flow gap, pressure change, ranking and missing-meter behavior. |
| [L-Town](http://127.0.0.1:5000/benchmark) | Inspect the opening recorded event, use Compare with AI, then return to Recorded and choose Replay onset | Check the suggested pipes against the known event and watch the queue change. |
| [Bengaluru](http://127.0.0.1:5000/map) | Open Inspection priorities, review BLR-148 and follow its source under Reports | Trace an area-based inspection suggestion back to the original report. |

## How to interpret the numbers

### Campus simulation

[simulation.py](simulation.py) generates one reading per minute for 15 minutes. The scenario begins at minute 10. Library, Residence and Clinic receive simulated losses of 7, 18 and 12 L/min respectively when selected. Peak demand adds 45% of each branch's baseline. These are demonstration settings.

The classifier uses inlet flow minus outlet flow and the pressure drop above the assumed normal drop of 0.003 bar per L/min of outlet flow. Three consecutive positive readings trigger an alert. Missing data breaks the streak. The meters bound the suspected section. Unmetered withdrawals, storage or faulty meters could invalidate the estimate in the field.

- Estimated L/h = average flow gap over the last three readings × 60, rounded and bounded below by zero for flagged branches.
- Potential L/day saved = estimated L/h × 24, assuming constant loss and a complete repair. In Three leaks, the noisy estimates total 358 + 1,112 + 598 = **2,068 L/h**, or **49,632 L/day** under those assumptions.
- Priority adds rounded loss points (L/h divided by 24, capped at 50), excess pressure points (bar × 30, capped at 30) and service points (8 library, 14 residence, 20 clinic). Medium starts at 40 and high at 70. These weights are design choices.

**Reproduced campus evaluation.** The random forest trains on 1,800 five-minute events (seed 12). A separate 1,000 events use seed 57 and a 1.2 multiplier on flow and downstream pressure noise. A test event counts as detected if any three consecutive readings trigger the classifier.

| Measure | Result | Calculation |
| --- | ---: | --- |
| Precision | 100% | 316 correct alerts out of 316 alerts |
| Recall | 91.33% | 316 detected out of 346 leak events, 30 missed |
| F1 | 95.47% | Harmonic mean of precision and recall |
| False alerts | 0 of 654 | Includes 291 normal demand peaks |
| Mean delay | 2.04 min | Elapsed time from first affected reading to alert among detected events |

Both sets share one simulator. These figures describe this synthetic test only. Real-world performance requires independent utility measurements and site verification.

### L-Town benchmark

The [BattLeDIM dataset](https://doi.org/10.5281/zenodo.4017659) supplies simulated network readings. [build.py](build.py) checks 10 files against [SHA-256 hashes](data/SHA256SUMS), checks five-minute timestamps and validates readings. Both 2018 and 2019 contain **105,120 timestamps** (365 × 24 × 12). Summing 82 demand channels reduces 119 raw sensor channels to 38 columns. The checksums detect changes relative to this repository's input snapshot.

**Source verification.** All nine bundled CSVs matched the MD5 digests in the [Zenodo record](https://zenodo.org/records/4017659). The network file differs from the Zenodo geometry. This project uses the [KIOS competition network](https://github.com/KIOS-Research/BattLeDIM/blob/master/Scoring%20Algorithm/competition_data/L-TOWN.inp), verified against its Git LFS SHA-256 pointer. File checks establish provenance and integrity. Model performance depends on the test design.

Only 2018 includes pipe-level reference labels in this build. At 22:15 on 15 March 2018 the [leakage CSV](data/raw/2018_Leakages.csv) lists p673 at 28.40, p461 at 19.99, p257 at 6.75 and p427 at 0.57 m³/h. These sum to **55.71 m³/h**. The AI peak graph estimates the largest individual leak at each five-minute step. Divide a rate by 12 for the volume in that interval. The largest pipe can change during the 24-hour window.

[core.py](core.py) uses a pressure baseline and a random forest regressor trained on January–June 2018. The opening event falls inside training. [topology.py](topology.py) searches connected pipes near pressure deficits. In the opening case p155 ranks ahead of p673, which appears among the candidates. Treat the replay as a demonstration. The 2019 sensor series supports estimates only because the original project recorded a checksum discrepancy for that year's leakage labels.

### Bengaluru reports

The [report list](data/city/evidence.csv) contains 19 selected articles with publication dates and URLs. The map uses 378 historical supply lines and 243 ward references. The closest eligible line within 1.5 km of a road or ward reference can become an inspection suggestion. The app uses a fixed scoring date of 16 December 2026.

For BLR-148, **95/100** comes from reported impact (40), recency (25), follow-up (20) and proximity (10). The 377 m gap measures distance from the Shantinagar reference to the mapped line. The article describes discoloured water and leaves the cause unresolved. A crew must confirm the location and condition. See [city methodology and map licences](CITY.md) for sources, exclusions and all score bands.

## Technology

| Component | Purpose |
| --- | --- |
| HTML, CSS, JavaScript, SVG and Leaflet | Interactive dashboards, charts, pipe diagrams and map layers |
| Python and Flask | Local web server and JSON endpoints |
| NumPy, pandas and SciPy | Simulation, numerical operations and sensor data preparation |
| scikit-learn and joblib | Classification, regression and local model storage |
| SQLite | Benchmark archive, sensor imports, field observations and work orders |

Versions are pinned in [requirements.txt](requirements.txt). The optional map preparation utility also uses Shapely and pyproj. The web app uses the prepared layers.

## Reproduce the checks

Stop the server first. On Windows, **REBUILD.bat** rebuilds the archive and runs the tests. In an activated environment on any platform, run the following from the project root.

```sh
python build.py
python -m unittest discover -s tests -v
python -c "from simulation import train; print(train()[1])"
```

The clean Windows rebuild passed **26 tests** covering campus scenarios, benchmark replay, validation, map matching, scoring and work orders. The app regenerates the archive and model locally. The repository excludes local work orders, user imports, virtual environments and caches.

See [operations and API guide](OPERATIONS.md) for CSV formats, benchmark scoring, thresholds and data credits. The benchmark data uses CC BY 4.0. See [CITY.md](CITY.md) for the distinct reuse terms of the ward, road and historical water line layers. The historical line archive has no explicit redistribution licence in its linked README.
