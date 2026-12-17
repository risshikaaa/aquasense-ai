# AquaSense AI

**[Open the live prototype](https://risshikaaa.github.io/aquasense-ai/)**

The public demo includes campus scenarios, the opening L-Town replay and the Bengaluru map. Run the full app locally to save inspections or import sensor files.

AquaSense AI helps maintenance teams decide which pipe to inspect first. The prototype uses simulated meter readings to flag possible leaks, estimates how much water could be lost and explains why one section ranks above another. A separate Bengaluru map shows how public reports can guide a site visit.

## Aquanauts · Team 15

| Team member | Registration number |
| --- | --- |
| Rishika Sharma | 2562050 |
| Ayushman Ghosh | 2562016 |
| Ajay Mohanlal Shivade | 2562202 |
| Ansh Kamboj | 2561307 |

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
| [Campus](https://risshikaaa.github.io/aquasense-ai/) | Run **Peak demand**, then **Residence leak**. | Watch how much water enters and leaves the pipe. During the leak, the gap grows and pressure drops. |
| [L-Town](https://risshikaaa.github.io/aquasense-ai/benchmark/) | Click **Replay onset**, then **Locate pipe**. | Watch the alert appear and see where the pipe is on the map. |
| [Bengaluru](https://risshikaaa.github.io/aquasense-ai/map/) | Open **Inspection priorities** and select **BLR-148**. | See why the team would check this pipe first. |

## How to interpret the numbers

### Campus simulation

Imagine a pipe carrying water to a residence. The inlet meter measures how much water enters. The outlet meter measures how much reaches the building. If 110 litres enter in one minute and 92 leave, **18 litres are unaccounted for**. This example assumes there are no taps or tanks between the meters.

The [campus simulator](simulation.py) generates one reading per minute for 15 minutes. The selected scenario starts at minute 10. During **Peak demand**, both flows rise together. During a simulated leak, the flow gap grows and pressure falls more than expected.

The model learns these patterns from examples. Three leak-like readings in a row trigger an alert for the section between the meters. **Missing reading** shows what happens when a meter stops reporting. The app marks the data gap and withholds the loss estimate.

- **Hourly loss** uses the average flow gap over the last three readings. A gap of 18 litres per minute gives 18 ? 60 = **1,080 litres per hour**.
- **Potential savings** assume the leak continues at the same rate for 24 hours and a repair stops it completely. In this example, 1,080 ? 24 = **25,920 litres per day**.
- **Inspection priority** combines water loss (up to 50 points), unexpected pressure drop (up to 30) and service importance (up to 20). Run **Three leaks** to see the ranking. Open **How scoring works** for the calculation.

### How well did the campus model perform?

We trained a random forest on 1,800 simulated events and tested it on 1,000 separate events with more variation in the meter readings. Each event lasted five minutes.

| Measure | Result | Calculation |
| --- | ---: | --- |
| Precision | 100% | 316 correct alerts out of 316 alerts |
| Recall | 91.33% | 316 detected out of 346 leak events, 30 missed |
| F1 | 95.47% | Harmonic mean of precision and recall |
| False alerts | 0 of 654 | Includes 291 normal demand peaks |
| Mean delay | 2.04 min | Elapsed time from first affected reading to alert among detected events |

Both sets share one simulator. These figures describe this synthetic test only. Real-world performance requires independent utility measurements and site verification.

### L-Town benchmark

L-Town is a simulated town with a network of water pipes. A benchmark is a test case with a known result. Here, the saved meter readings give the app clues, and the 2018 leak records tell us which pipes actually leaked in the simulation.

**Replay onset** takes you back 15 minutes before the emergency alert. The app plays the saved readings in five-minute steps. When the alert appears, **Locate pipe** shows the recorded pipe on the network.

**How to read the numbers**

- **Recorded loss** adds up all the leaks listed at the selected time. In the opening example, four pipes lose a combined **55.71 m?/h**. The largest leak is on **p673** at **28.40 m?/h**. [View the original leak records](data/raw/2018_Leakages.csv).
- **AI peak** shows the estimated rate of the biggest individual leak at each point over the last 24 hours. For example, 24 m?/h means 24,000 litres per hour, or about 2,000 litres during one five-minute interval.
- **Suggested pipes** are places to inspect near sensors showing unusual pressure drops. In the opening example, the app suggests p155 first and also includes p673. A crew would still need to check which pipe is leaking.

The opening example comes from the period used to train the model. It demonstrates how the replay works. The 2019 readings support estimates only. [Data sources and technical details](OPERATIONS.md#data-credits).

### Bengaluru reports

The [report list](data/city/evidence.csv) contains 19 selected articles with publication dates and URLs. The map uses 378 historical supply lines and 243 ward references. The closest eligible line within 1.5 km of a road or ward reference can become an inspection suggestion. The app uses a fixed scoring date of 16 December 2026.

**Preventive** means a crew should visit the suggested location to check whether there is a problem.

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
