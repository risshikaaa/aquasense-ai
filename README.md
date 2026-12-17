# AquaSense AI

**[Open the live prototype](https://risshikaaa.github.io/aquasense-ai/)**

## Project overview

AquaSense AI helps water maintenance teams decide which pipe to inspect first. High water use and a leak can both increase flow. The prototype compares water entering and leaving a pipe with changes in pressure to flag a possible leak, estimate water loss and explain its inspection priority.

The campus simulation demonstrates detection. L-Town lets you replay a saved event from a larger simulated network. The Bengaluru map uses historical pipelines and public reports to suggest places for field checks.

## Aquanauts · Team 15

| Team member | Registration number |
| --- | --- |
| Rishika Sharma | 2562050 |
| Ayushman Ghosh | 2562016 |
| Ajay Mohanlal Shivade | 2562202 |
| Ansh Kamboj | 2561307 |

## Key functionalities

- **Leak detection** uses flow and pressure together to distinguish a suspected leak from a rise in demand.
- **Location and evidence** highlight the affected campus branch and show its sensor readings over time.
- **Water loss estimates** show litres per hour and potential daily savings if a repair stops the loss.
- **Inspection priorities** rank suspected leaks and show how each score was calculated.
- **Benchmark replay** shows how an alert develops over time in L-Town.
- **Bengaluru inspections** connect public reports to nearby mapped pipes. The local app also supports field observations, work orders and CSV exports.

## Project workflow

1. **Generate readings.** The campus simulator creates 15 minutes of readings for the Library, Residence and Clinic. The selected event starts at minute 10.
2. **Check the meters.** The app calculates the difference between inlet and outlet flow and checks whether pressure dropped more than expected for the current demand. A missing reading interrupts the check.
3. **Detect a possible leak.** A random forest model examines each minute of data. Three consecutive leak-like readings trigger an alert.
4. **Locate the section.** The dashboard highlights the branch between the two meters. A crew would need to confirm the exact location on site.
5. **Estimate the loss.** The app averages the flow difference over the last three readings. For example, a gap of 18 litres per minute gives 1,080 litres per hour. If that rate continues for 24 hours and a repair stops the leak completely, the potential saving is 25,920 litres.
6. **Rank inspections.** The campus score gives up to 50 points for estimated loss, 30 for unexpected pressure drop and 20 for the importance of the service. The highest score appears first.

## Setup and installation

The [public demo](https://risshikaaa.github.io/aquasense-ai/) runs in a browser using precomputed results. It includes the campus scenarios, the opening L-Town replay and the Bengaluru map. Install the full app locally to explore other archive dates, import readings or save inspection records.

### Windows

1. Install **64-bit Python 3.12**.
2. Select **Code → Download ZIP** on GitHub and extract the entire folder.
3. Open the folder containing `app.py` and double-click **START.bat**.
4. Keep the terminal open. The first launch needs internet access to install packages. It then checks the bundled data, trains the benchmark model and builds the local database.
5. Open [http://127.0.0.1:5000/](http://127.0.0.1:5000/) if the browser does not open automatically.

### macOS or Linux

Install Python 3.12 and Git, then run these commands in a terminal.

```sh
git clone https://github.com/risshikaaa/aquasense-ai.git
cd aquasense-ai
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python app.py --open
```

Press **Ctrl+C** in the terminal to stop the server.

## Usage instructions

### 1. Try the [campus simulation](https://risshikaaa.github.io/aquasense-ai/)

1. Choose **Peak demand** and click **Run scenario**. Both flows rise together and the network stays normal.
2. Run **Residence leak**. Select **B–D** to see the flow gap and pressure drop.
3. Run **Three leaks** and open **How scoring works** to see why one branch ranks first.
4. Run **Missing reading** to see how the app handles an offline meter. Click **Reset** to return to normal.

### 2. Replay the [L-Town benchmark](https://risshikaaa.github.io/aquasense-ai/benchmark/)

1. Click **Replay onset** to go back 15 minutes before the emergency alert.
2. Watch the readings advance in five-minute steps until the alert appears.
3. Click **Locate pipe** to see the recorded pipe on the network.

The recorded total adds up all listed leaks. Each point on the **AI peak** graph estimates the hourly rate of the largest individual leak at that time.

### 3. Review a [Bengaluru inspection](https://risshikaaa.github.io/aquasense-ai/map/)

1. Open **Inspection priorities** and select **BLR-148** in the 2026 list.
2. Review the score and choose **Locate on map**. The pin marks a nearby historical pipe that needs verification.
3. Open **Reports** to read the source. In the local app, use **Start inspection** to track a visit and record findings.

## Technology and validation

The interface uses HTML, CSS, JavaScript, SVG and Leaflet. Python and Flask serve the local app. NumPy and pandas prepare readings, scikit-learn trains the models, and SQLite stores the benchmark archive and local inspection records. [Package versions](requirements.txt)

The campus model trained on 1,800 simulated events and was tested on 1,000 separate events from the same simulator. It detected **316 of 346 leak events** and raised **zero alerts in 654 normal events**. These results apply to the campus simulation. Field performance would require testing with real utility data.

To reproduce the checks, stop the local server and run **REBUILD.bat** on Windows. On macOS or Linux, run `python build.py` followed by `python -m unittest discover -s tests -v` in the activated environment.

[Benchmark data sources and technical details](OPERATIONS.md) · [Bengaluru map sources and scoring](CITY.md)
