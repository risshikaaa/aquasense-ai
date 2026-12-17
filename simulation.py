"""Independent synthetic branch meters. No city data or benchmark labels are inputs."""
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import precision_recall_fscore_support

# Destination, typical demand (L/min), service importance (points)
BRANCHES = {"BC": ("Library", 63, 8), "BD": ("Residence", 95, 14), "BE": ("Clinic", 46, 20)}
SCENARIOS = {
    "normal": {}, "peak": {}, "library": {"BC": 7},
    "residence": {"BD": 18}, "clinic": {"BE": 12},
    "multiple": {"BC": 7, "BD": 18, "BE": 12}, "offline": {"BD": 18}
}


def meters(rng, demand, loss, noise=1):
    """Independent measurement noise and a demand-dependent friction drop."""
    size = np.shape(loss)
    inlet = demand + loss + rng.normal(0, 1.25 * noise, size)
    outlet = demand + rng.normal(0, 1.25 * noise, size)
    upstream = 5 + rng.normal(0, .04, size)
    downstream = upstream - .003 * demand - .055 * loss + rng.normal(0, .10 * noise, size)
    return np.stack([inlet, outlet, upstream, downstream], axis=-1).round(2)


def features(data):
    inlet, outlet, upstream, downstream = data.T
    return np.column_stack([inlet - outlet, upstream - downstream - .003 * outlet])


def sample(seed, count, noise):
    rng = np.random.default_rng(seed)
    loss = rng.uniform(2, 22, (count, 1)) * (rng.random((count, 1)) < .35)
    demand = rng.uniform(42, 105, (count, 1))
    peak = rng.random((count, 1)) < .45
    demand = demand * (1 + .45 * peak) + rng.normal(0, 2, (count, 5))
    return meters(rng, demand, np.broadcast_to(loss, demand.shape), noise), loss[:, 0] > 0, peak[:, 0]


def detect(model, readings):
    valid = np.isfinite(readings).all(axis=-1)
    hits = np.zeros(valid.shape, dtype=bool)
    if valid.any():
        hits[valid] = model.predict(features(readings[valid]))
    # Require three consecutive one-minute readings. A gap interrupts evidence.
    return hits[..., :-2] & hits[..., 1:-1] & hits[..., 2:]


def train():
    data, labels, _ = sample(12, 1800, 1)
    model = RandomForestClassifier(n_estimators=48, max_depth=7, random_state=42)
    model.fit(features(data.reshape(-1, 4)), np.repeat(labels, 5))
    test, truth, peak = sample(57, 1000, 1.2)
    flags = detect(model, test)
    alerts = flags.any(axis=1)
    p, r, f, _ = precision_recall_fscore_support(truth, alerts, average="binary")
    detected = flags[truth & alerts]
    metrics = dict(precision=p, recall=r, f1=f, events=len(test),
                   false=int(sum(alerts & ~truth)), healthy=int(sum(~truth)),
                   peakFalse=int(sum(alerts & ~truth & peak)), peak=int(sum(~truth & peak)),
                   delay=float(np.mean(detected.argmax(axis=1) + 2)))
    return model, metrics


def simulate(model, scenario):
    if scenario not in SCENARIOS:
        raise ValueError("Unknown simulation. Choose a listed scenario.")
    rows = []
    minutes = np.arange(15)
    for index, (key, (name, base, impact)) in enumerate(BRANCHES.items()):
        rng = np.random.default_rng(100 + index)
        demand = base + 3 * np.sin(minutes / 2) + rng.normal(0, 1, len(minutes))
        demand += (minutes >= 10) * base * .45 * (scenario == "peak")
        loss = (minutes >= 10) * SCENARIOS[scenario].get(key, 0)
        data = meters(rng, demand, loss)
        if scenario == "offline" and key == "BD":
            data[-1, 1] = np.nan
        available = np.isfinite(data[-3:]).all()
        alert = bool(detect(model, data)[-1])
        rate = pressure = volume = severity = 0
        if alert:
            balance, drop = features(data[-3:]).mean(axis=0)
            rate = max(0, round(balance * 60))
            pressure = round(max(0, drop), 2)
            volume = min(50, round(rate / 24))
            severity = min(30, round(pressure * 30))
        score = volume + severity + (impact if alert else 0)
        rows.append(dict(id=key, name=name, impact=impact, rate=rate, pressure=pressure,
                         score=score, volume=volume, severity=severity, alert=alert,
                         available=bool(available), readings=[
                             [float(v) if np.isfinite(v) else None for v in row] for row in data]))
    return rows


def register_demo(app):
    from flask import request, jsonify
    model, metrics = train()

    @app.get("/")
    def home():
        return app.send_static_file("monitor.html")

    @app.get("/api/simulation")
    def simulation():
        scenario = request.args.get("scenario", "normal")
        return jsonify(rows=simulate(model, scenario), metrics=metrics, scenario=scenario)
