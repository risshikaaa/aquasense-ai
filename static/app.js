// The only default time is a recorded four-leak incident. The archive never advances on its own.
const firstCase = 1521152100;
let state = { feed: 0, mode: "recorded", t: firstCase },
  sources = [],
  orders = [],
  reports = [],
  active = [],
  series = "loss",
  timer,
  run = false,
  pending = 0,
  sound = null,
  seen = "",
  watch = null,
  loading = false,
  stopAt = null,
  modal = "",
  lastRefresh = 0;
const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const tone = (level) =>
  "var(--" +
  ({ Emergency: "critical", High: "high", Medium: "amber", Low: "low" }[
    level
  ] || "brand") +
  ")";
const tag = (l) =>
  '<span class="tag" style="--tone:' +
  tone(l) +
  '"><b class="dot"></b>' +
  esc(l) +
  "</span>";
const iso = (t) => new Date(t * 1000).toISOString().slice(0, 16);
const local = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
const epoch = (x) => Date.parse(x + "Z") / 1000;
const year = (t) => Number(iso(t).slice(0, 4));
const date = (t) =>
  new Date(t * 1000).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }) +
  " · " +
  iso(t).slice(11);
const fmt = (n) => (n == null ? "Unknown" : Number(n).toFixed(2));
const span = (n) =>
  n >= 1440
    ? Math.floor(n / 1440) + "d " + Math.floor((n % 1440) / 60) + "h"
    : n >= 60
      ? Math.floor(n / 60) + "h " + (n % 60) + "m"
      : n + " min";
const pipe = (k) => graph.links[k];
const ends = (k) => (pipe(k) ? pipe(k).a + " → " + pipe(k).b : "Network");
const field = () => state.mode === "field";
const ai = () => state.mode === "ai";
const src = () =>
  sources.find(
    (s) => s.id === state.feed && state.t >= s.first && state.t <= s.last,
  );
const link = (key, label, ico = "right") =>
  '<button class="link" id="' + key + '">' + label + icon(ico) + "</button>";
const btn = (id, label, primary = true) =>
  '<button id="' +
  id +
  '" class="' +
  (primary ? "primary " : "") +
  'wide">' +
  label +
  "</button>";
function message(text, error = false) {
  if (error && $("dialog").open) {
    $("error").textContent = text;
    $("error").hidden = false;
    return;
  }
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(message.timer);
  message.timer = setTimeout(() => ($("toast").hidden = true), 4300);
}
async function api(path, data, method = "POST") {
  const opts =
    data instanceof FormData
      ? { method, body: data }
      : data
        ? {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }
        : {};
  const r = await fetch("/api/" + path, opts);
  const j = await r.json();
  if (!r.ok) throw Error(j.error || "Unable to read the local database.");
  return j;
}
window.onunhandledrejection = (e) => {
  message(e.reason?.message || "Check the local server.", true);
  console.error(e.reason);
};
function openBox(title, content, key = "") {
  pause();
  modal = key;
  $("error").hidden = true;
  $("heading").textContent = title;
  $("body").innerHTML = content;
  if (!$("dialog").open) $("dialog").showModal();
  $("dialog").scrollTop = 0;
}
function closeBox() {
  $("dialog").close();
  modal = "";
}
$("close").onclick = closeBox;
$("dialog").onclick = (e) => {
  if (e.target === $("dialog")) {
    let r = e.target.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      closeBox();
  }
};
$("dialog").onclose = () => (modal = "");
function theme() {
  $("theme").innerHTML = icon(
    document.documentElement.dataset.theme === "dark" ? "sun" : "moon",
  );
}
$("theme").onclick = () => {
  let root = document.documentElement;
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem("aqua-theme", root.dataset.theme);
  theme();
};
theme();
function chime() {
  if (!sound) return;
  [660, 880].forEach((hz, i) => {
    const o = sound.createOscillator(),
      v = sound.createGain(),
      t = sound.currentTime + 0.23 * i;
    o.type = "sine";
    o.frequency.value = hz;
    v.gain.setValueAtTime(0.001, t);
    v.gain.exponentialRampToValueAtTime(0.12, t + 0.03);
    v.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    o.connect(v);
    v.connect(sound.destination);
    o.start(t);
    o.stop(t + 0.25);
  });
}
$("audio").onclick = async () => {
  if (sound) {
    await sound.close();
    sound = null;
  } else {
    sound = new AudioContext();
    await sound.resume();
    chime();
  }
  $("audio").innerHTML = icon(sound ? "alarm" : "mute");
  $("audio").title = sound ? "Mute emergency sound" : "Turn on emergency sound";
  $("audio").setAttribute("aria-label", $("audio").title);
  message(
    sound
      ? "Emergency sound enabled for this tab."
      : "Sound off. Visual alerts stay on.",
  );
};
const sameOrder = (k) =>
  orders.find(
    (o) => o.feed === state.feed && o.asset === k && o.status !== "Closed",
  );
async function refresh() {
  [orders, reports, sources] = await Promise.all([
    api("orders"),
    api("reports"),
    api("sources"),
  ]);
  lastRefresh = Date.now();
  let n = orders.filter((o) => o.status !== "Closed").length;
  $("badge").hidden = !n;
  $("badge").textContent = n;
}
function pause() {
  run = false;
  clearTimeout(timer);
  stopAt = null;
  $("play").innerHTML = icon("play");
  $("play").setAttribute("aria-label", "Play readings");
  $("play").title = "Play five-minute readings";
}
async function show(next, reset = true) {
  const id = ++pending;
  if (reset) {
    pause();
    closeBox();
    $("incoming").hidden = true;
    selected = "";
    $("locator").hidden = true;
    camera = { x: 1480, y: 835, zoom: 1 };
  }
  loading = true;
  try {
    let data =
      next.mode === "field"
        ? {
            mode: "field",
            pressure: {},
            items: reports.filter(
              (r) =>
                r.status !== "Closed" &&
                (!next.year || year(r.t) === next.year),
            ),
            path: null,
          }
        : await api(
            "snapshot?" +
              new URLSearchParams({
                feed: next.feed,
                t: next.t,
                mode: next.mode,
              }),
          );
    if (id !== pending) return;
    state = { ...next };
    reading = data;
    if (reset) {
      localStorage.setItem("aqua-view", JSON.stringify(state));
      $("ranked").scrollTop = 0;
    }
    render();
  } catch (e) {
    pause();
    throw e;
  } finally {
    if (id === pending) loading = false;
  }
}
const openField = (y = null) =>
  show({ mode: "field", feed: -1, t: 0, year: y });
const jump = (t, mode = state.mode, feed = state.feed) =>
  show({ t, mode, feed });
function render() {
  active = ai() ? reading.candidates : reading.items;
  const first = reading.items[0],
    k = active[0]?.asset,
    level = first?.level,
    emergency = level === "Emergency";
  const key = reading.items
    .filter((r) => r.level === "Emergency")
    .map((r) =>
      [
        state.mode,
        state.feed,
        r.asset,
        field() ? r.id : state.t - 60 * r.minutes,
      ].join("/"),
    )
    .sort()
    .join("|");
  if (key && key.split("|").some((k) => !seen.split("|").includes(k))) {
    chime();
    if (run && (!stopAt || state.t >= stopAt)) {
      pause();
      message("Emergency threshold reached. Replay paused.");
    }
  }
  seen = key;
  document.title =
    (emergency ? "Emergency · " : "") +
    "AquaSense AI · " +
    (field()
      ? "Field reports"
      : state.feed
        ? "Sensor readings"
        : "Archive replay");
  $("sourceName").textContent = field()
    ? "L-Town · Open field reports"
    : state.feed
      ? "L-Town · " + src().name + " · Sensor readings"
      : "L-Town · Simulated archive replay";
  $("sourceText").textContent = field()
    ? "Field reports"
    : ai()
      ? "Sensor AI"
      : "Recorded leaks";
  $("when").textContent = field() ? state.year || "All years" : date(state.t);
  $("play").hidden = field();
  const reason = first?.observation;
  const msg = first
    ? first.rate != null
      ? (field() ? reason + " · " : "") + fmt(first.rate) + " m³/h"
      : "Rate unknown · " + reason
    : "";
  const point = k ? pipe(k) : null;
  const title = first
    ? (emergency ? "Emergency" : "Priority: " + level) +
      " · " +
      (k
        ? ai()
          ? "Check near " + reading.anchor
          : "Inspect " + k + " first"
        : "Check network pressure")
    : field()
      ? "No open reports"
      : ai()
        ? "No AI alert"
        : "No recorded leak";
  const detail = first
    ? ai()
      ? msg +
        " estimated peak · " +
        (k
          ? "One suspected incident. Verify the highlighted pipes."
          : "Too little location evidence. Check the sensor readings.")
      : msg +
        " between " +
        point.a +
        " and " +
        point.b +
        " · " +
        (emergency
          ? "Immediate inspection needed"
          : level === "High"
            ? "Arrange a prompt inspection"
            : "Review in priority order")
    : field()
      ? "Record a pipe ID and what you observed to start an inspection."
      : ai()
        ? "Estimated peak " +
          fmt(reading.loss) +
          " m³/h · Alert threshold above 15 m³/h. Smaller leaks may still exist."
        : "No positive rate in the 14 recorded pipe channels at this time.";
  $("warning").style.setProperty("--tone", tone(level));
  $("warning").innerHTML =
    "<i>" +
    icon(emergency ? "alarm" : first ? "flag" : "check") +
    "</i><div><h2><span>" +
    esc(title.split(" · ")[0]) +
    "</span>" +
    esc(
      title.includes(" · ") ? " · " + title.split(" · ").slice(1).join("") : "",
    ) +
    "</h2><p>" +
    esc(detail) +
    '</p></div><div class="row">' +
    (emergency && !field() ? link("replay", "Replay onset", "replay") : "") +
    '<button class="flag" id="act">' +
    (k
      ? "Locate pipe"
      : first
        ? "Review evidence"
        : field()
          ? "Report leak"
          : "View alerts") +
    icon("arrow") +
    "</button></div>";
  $("act").onclick = () =>
    k
      ? selectAsset(k)
      : first
        ? evidence()
        : field()
          ? reportForm()
          : historyBox();
  if ($("replay")) $("replay").onclick = () => replay();
  $("key").innerHTML =
    '<b class="dot" style="--tone:' +
    tone(ai() ? "Medium" : level || "Emergency") +
    '"></b>' +
    (ai() ? "Suggested search" : "Priority marker");
  $("queueTitle").textContent = ai() ? "Inspection order" : "Repair priority";
  $("summary").textContent = ai()
    ? first
      ? active.length + " candidate pipes · One suspected incident"
      : "No active AI alert"
    : active.length +
      (field() ? " open reports" : " active leaks") +
      " · Highest priority first";
  $("ranked").innerHTML =
    active
      .map((r, j) => {
        let p = r.asset,
          item = ai() ? first : r;
        let task = sameOrder(p);
        return (
          '<button data-pipe="' +
          p +
          '" style="--tone:' +
          tone(item.level) +
          '" class="rank ' +
          (selected === p ? "sel" : "") +
          '"><span class="number">' +
          (j + 1) +
          '</span><span><span class="row"><strong>' +
          p +
          "</strong>" +
          (ai() ? "" : tag(item.level)) +
          '</span><span class="meta">' +
          ends(p) +
          '</span></span><span class="amount">' +
          (ai()
            ? r.distance + " m"
            : item.rate == null
              ? "—"
              : fmt(item.rate) + " <small>m³/h</small>") +
          '<span class="meta">' +
          (task
            ? task.status
            : ai()
              ? r.via
                ? "via " + r.via
                : "from " + reading.anchor
              : item.score + "/100") +
          "</span></span>" +
          icon("right") +
          "</button>"
        );
      })
      .join("") ||
    '<div class="empty">' +
      (first
        ? "The model cannot reliably narrow this alert to a pipe. Inspect the strongest pressure changes."
        : field()
          ? "No unresolved reports in this period. Select All years to see older open reports."
          : "No pipes flagged at this time. Use Alert history to review past incidents.") +
      "</div>";
  document
    .querySelectorAll("[data-pipe]")
    .forEach((el) => (el.onclick = () => selectAsset(el.dataset.pipe)));
  $("endQueue").innerHTML =
    "<small>" +
    (field()
      ? "Field observations"
      : ai()
        ? "Verify on site"
        : "From benchmark records") +
    "</small>" +
    link(
      "more",
      field() ? "Work orders" : ai() ? "Sensor evidence" : "Compare with AI",
    );
  $("more").onclick = () =>
    field() ? workBox() : ai() ? evidence() : jump(state.t, "ai", state.feed);
  $("trend").hidden = field();
  if (!field()) plot();
  drawGraph();
}
async function getEvents() {
  const target = state.feed;
  let data = await api("events?feed=" + target + "&mode=" + state.mode);
  return data.filter((e) => target || year(e.start) === year(state.t));
}
async function replay() {
  const first = reading.items[0],
    t = state.t;
  pause();
  let e = (await getEvents()).find(
    (e) => e.start <= t && e.finish >= t && (ai() || e.asset === first.asset),
  );
  if (!e?.alarm || t !== state.t) return;
  let start = Math.max(src().first, e.alarm - 900);
  if (start === e.alarm)
    return message("The first available reading is already an emergency.");
  await jump(start);
  stopAt = e.alarm;
  message("Replaying the 15 minutes before the alert.");
  play();
}
function play() {
  if (run) return pause();
  if (field()) return;
  if (state.t >= src().last)
    return message("End of the available readings. Pick an earlier time.");
  run = true;
  $("play").innerHTML = icon("pause");
  $("play").title = "Pause";
  $("play").setAttribute("aria-label", "Pause readings");
  async function step() {
    if (!run) return;
    await show({ ...state, t: state.t + 300 }, false);
    if (!run || state.t >= src().last || (stopAt && state.t >= stopAt))
      return pause();
    timer = setTimeout(step, 1100);
  }
  timer = setTimeout(step, 1100);
}
$("play").onclick = play;
function plot() {
  let h = reading.history;
  const vars = {
    loss: [ai() ? "AI peak" : "Total loss", "m³/h", "var(--critical)"],
    pressure: ["Pressure", "m head", "var(--brand)"],
    flow: ["Inlet flow", "m³/h", "var(--blue)"],
    demand: ["Demand", "m³/h", "var(--amber)"],
  };
  let [title, unit, color] = vars[series],
    v = h[series],
    n = v.length,
    last = v[n - 1],
    hi = Math.max(...v),
    lo = Math.min(...v);
  $("trendTitle").textContent = n === 288 ? "Last 24 hours" : "Recent readings";
  $("tabs").innerHTML = Object.entries(vars)
    .map(
      ([k, val]) =>
        '<button class="' +
        (series === k ? "on" : "") +
        '" data-series="' +
        k +
        '">' +
        val[0] +
        "</button>",
    )
    .join("");
  $("tabs")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = () => {
          series = b.dataset.series;
          plot();
        }),
    );
  $("stats").innerHTML =
    "<span><b>" +
    fmt(last) +
    "</b>" +
    unit +
    (series === "pressure" ? " · 33-sensor mean" : "") +
    "</span><span>Min " +
    fmt(lo) +
    "</span><span>Max " +
    fmt(hi) +
    "</span>" +
    (series === "loss"
      ? "<span>" +
        fmt(reading.volume) +
        " m³ " +
        (ai() ? "estimated from peak rates" : "recorded loss") +
        "</span>"
      : "");
  const pad = Math.max(0.04, (hi - lo) * 0.15),
    y = (x) => 106 - (96 * (x - lo + pad)) / (hi - lo + 2 * pad);
  let line =
    "M" +
    v
      .map(
        (a, i) =>
          ((i * 1000) / Math.max(1, n - 1)).toFixed(2) + " " + y(a).toFixed(2),
      )
      .join("L");
  $("chart").innerHTML =
    '<svg class="plot" viewBox="0 0 1000 115" preserveAspectRatio="none" style="color:' +
    color +
    '"><defs><linearGradient id="wash" x2="0" y2="100%"><stop stop-color="currentColor" stop-opacity=".17"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs><path d="M0 12h1000M0 59h1000M0 106h1000" stroke="var(--border)" stroke-dasharray="4 5"/>' +
    (n > 1
      ? '<path d="' +
        line +
        'L1000 115H0Z" fill="url(#wash)"/><path d="' +
        line +
        '" vector-effect="non-scaling-stroke" stroke="currentColor" stroke-width="2" fill="none"/>'
      : '<circle cx="0" cy="58" r="3" fill="currentColor"/>') +
    '</svg><div id="cross" hidden><b></b></div>';
  $("scale").innerHTML = Array.from(
    { length: Math.min(5, n) },
    (_, j) =>
      "<span>" +
      iso(
        h.t[Math.round(((n - 1) * j) / Math.max(1, Math.min(4, n - 1)))],
      ).slice(11) +
      "</span>",
  ).join("");
  const at = (e) => {
    let b = $("chart").getBoundingClientRect();
    return Math.max(
      0,
      Math.min(n - 1, Math.round(((e.clientX - b.left) / b.width) * (n - 1))),
    );
  };
  $("chart").onpointermove = (e) => {
    let i = at(e),
      el = $("cross");
    el.hidden = false;
    el.style.left = (100 * i) / Math.max(1, n - 1) + "%";
    el.firstChild.style.left = i > n / 2 ? "-164px" : "3px";
    el.firstChild.textContent =
      iso(h.t[i]).slice(11) + " · " + fmt(v[i]) + " " + unit;
  };
  $("chart").onpointerleave = () => ($("cross").hidden = true);
  $("chart").onclick = (e) => jump(h.t[at(e)]);
}
function tiles(values) {
  return (
    '<div class="tiles">' +
    values
      .map(([a, b]) => "<div>" + esc(a) + "<b>" + esc(b) + "</b></div>")
      .join("") +
    "</div>"
  );
}
function sketch(k) {
  // Schematic of the two endpoints plus the connected branches in their actual directions.
  const e = pipe(k),
    a = graph.nodes[e.a],
    b = graph.nodes[e.b],
    s = Math.min(
      215 / (Math.abs(a.x - b.x) || 1),
      58 / (Math.abs(a.y - b.y) || 1),
    );
  const pt = (n) => [
    215 + s * (n.x - (a.x + b.x) / 2),
    69 - s * (n.y - (a.y + b.y) / 2),
  ];
  let links = "",
    dots = "";
  for (let key of [e.a, e.b]) {
    const node = graph.nodes[key],
      [x, y] = pt(node);
    for (let id of node.links.filter((id) => id !== k)) {
      let other = pipe(id),
        [u, v] = pt(graph.nodes[other.a === key ? other.b : other.a]);
      let len = Math.hypot(u - x, v - y) || 1;
      links +=
        '<path d="M' +
        x +
        " " +
        y +
        "l" +
        ((u - x) * 200) / len +
        " " +
        ((v - y) * 200) / len +
        '" stroke="var(--pipe)" stroke-width="3"/>';
    }
    dots +=
      '<circle cx="' +
      x +
      '" cy="' +
      y +
      '" r="7" fill="var(--card)" stroke="var(--brand)" stroke-width="4"/><text text-anchor="middle" x="' +
      (x + (x < 215 ? -32 : 32)) +
      '" y="' +
      (y + (y > 69 ? 24 : -16)) +
      '" font-size="16" stroke="var(--map)" stroke-width="5" paint-order="stroke" fill="var(--text)" font-weight="bold">' +
      key +
      "</text>";
  }
  return (
    '<svg class="sketch" viewBox="0 0 430 138">' +
    links +
    '<path d="M' +
    pt(a) +
    "L" +
    pt(b) +
    '" stroke="var(--brand)" stroke-width="7" stroke-linecap="round"/>' +
    dots +
    "</svg>"
  );
}
function locate(k) {
  selected = k;
  focusAsset(k);
  if (!$("mapPanel").classList.contains("full"))
    $("mapPanel").scrollIntoView({ block: "nearest" });
  $("locator").hidden = false;
  $("locator").innerHTML =
    '<div class="row"><b>' +
    k +
    "</b>" +
    (pipe(k) ? ends(k) : graph.nodes[k].kind) +
    '<button class="icon" aria-label="Clear selection">' +
    icon("x") +
    "</button></div>";
  $("locator").querySelector("button").onclick = clearPick;
  document
    .querySelectorAll("[data-pipe]")
    .forEach((b) => b.classList.toggle("sel", b.dataset.pipe === k));
}
function clearPick() {
  selected = "";
  $("locator").hidden = true;
  fit();
  document
    .querySelectorAll(".rank.sel")
    .forEach((b) => b.classList.remove("sel"));
}
$("fit").onclick = clearPick;
function selectAsset(k) {
  if (!reading) return;
  pause();
  locate(k);
  const e = pipe(k);
  if (!e || e.kind !== "pipe") {
    let n = graph.nodes[k],
      signal = reading.pressure[k];
    openBox(
      k + " · " + (e?.kind || n.kind),
      (signal
        ? tiles([
            ["Measured pressure", signal.value + " m"],
            ["Expected", signal.expected + " m"],
          ])
        : "") +
        "<p>" +
        ((n?.sensor || e?.metered) && !field()
          ? "This point is monitored. "
          : "") +
        "Connected assets</p>" +
        (n ? n.links : [e.a, e.b])
          .map(
            (id) =>
              '<button class="result" data-node="' +
              id +
              '">' +
              id +
              icon("right") +
              "</button>",
          )
          .join(""),
    );
    document
      .querySelectorAll("[data-node]")
      .forEach((b) => (b.onclick = () => selectAsset(b.dataset.node)));
    return;
  }
  const i = active.findIndex((r) => r.asset === k),
    r = active[i],
    item = ai() && r ? reading.items[0] : r,
    task = sameOrder(k);
  const title = k + " · " + ends(k);
  let desc = !r
    ? "No active alert is assigned to this pipe in the selected view."
    : ai()
      ? "Candidate " +
        (i + 1) +
        " of " +
        active.length +
        ". The pipe midpoint is about " +
        r.distance +
        " m along the network from " +
        reading.anchor +
        (r.via ? " via " + r.via + " (valve length excluded)" : "") +
        ". The estimated rate applies to the incident as a whole. Verify this pipe before scheduling a repair."
      : field()
        ? r.observation +
          " reported on " +
          date(r.t) +
          ". Verify the report on site."
        : "The benchmark records a leak on this pipe. The marker shows the pipe midpoint. The exact break position is unknown.";
  let facts = [
    ["Pipe length", fmt(e.length) + " m"],
    ["Diameter", e.diameter + " mm"],
  ];
  if (r) {
    facts.unshift(
      [
        ai() ? "Peak estimate" : field() ? "Reported rate" : "Recorded rate",
        item.rate == null ? "Not provided" : fmt(item.rate) + " m³/h",
      ],
      [
        ai() ? "Alert duration" : field() ? "Since report" : "Leak duration",
        span(item.minutes),
      ],
    );
    if (!ai())
      facts.push(
        ["Priority score", item.score + " / 100"],
        ["Connected links", e.connections],
      );
    if (!field())
      facts.push(
        [
          ai() ? "Estimated peak volume" : "Recorded event volume",
          Math.round(item.litres).toLocaleString() + " L",
        ],
        [
          "At this rate in 1 hour",
          Math.round(item.rate * 1000).toLocaleString() + " L",
        ],
      );
  }
  openBox(
    title,
    (r
      ? '<div class="flex">' +
        tag(item.level) +
        "<b>" +
        (ai() ? "Inspection" : "Priority") +
        " #" +
        (i + 1) +
        "</b></div>"
      : "") +
      sketch(k) +
      "<p>" +
      esc(desc) +
      "</p>" +
      tiles(facts) +
      (r
        ? "<p><b>Next step</b> · " +
          (item.level === "Emergency"
            ? "Request immediate inspection."
            : item.level === "High"
              ? "Assign an inspection promptly."
              : "Schedule a check in queue order.") +
          " Verify the segment from " +
          e.a +
          " to " +
          e.b +
          ".</p>"
        : "") +
      (task
        ? btn("manage", "Open work order #" + task.id)
        : field()
          ? btn("record", "Report a leak here")
          : btn("request", "Create work order")) +
      btn("zoomed", "Show on network", false) +
      (field() ? "" : link("record", "Report a current leak here", "plus")),
    "asset",
  );
  $("zoomed").onclick = () => {
    closeBox();
    locate(k);
  };
  if ($("record")) $("record").onclick = () => reportForm(k);
  if (task) $("manage").onclick = () => editOrder(task.id);
  if ($("request")) $("request").onclick = () => newOrder(k);
}
function evidence() {
  let points = Object.entries(reading.pressure)
    .sort((a, b) => b[1].z - a[1].z)
    .slice(0, 4);
  openBox(
    "Why this alert?",
    "<p>The model estimates the largest individual leak from sensor readings. Above 15 m³/h, it opens an alert. At 20 m³/h, it raises an emergency.</p>" +
      tiles([
        ["Estimated peak", fmt(reading.loss) + " m³/h"],
        ["Recent samples", reading.context + " of 12"],
      ]) +
      "<h3>Largest pressure shortfalls</h3><p>Recent deviations are measured in standard deviations (σ). The values in metres are the latest readings.</p>" +
      points
        .map(
          ([k, p]) =>
            '<div class="flex"><b>' +
            k +
            " · " +
            p.z +
            " σ</b><span>" +
            fmt(p.value) +
            " m vs " +
            fmt(p.expected) +
            " m expected</span></div>",
        )
        .join("") +
      "<p>" +
      (reading.path
        ? "The solid route connects " +
          reading.path.a +
          " and " +
          reading.path.b +
          " along " +
          reading.path.length +
          " m of pipes. Dashed branches offer other places to check."
        : active.length
          ? "There is no reliable two-sensor route. Inspect pipes within 150 m of the strongest anomaly at " +
            reading.anchor +
            ". Distances use pipe lengths only. A valve label marks a separate lead on the far side of a valve. Check its status before drawing conclusions."
          : "There is insufficient evidence for a local search. Review flow, demand and pressure before assigning a location.") +
      "</p>" +
      (active.length
        ? btn("start", "Locate " + active[0].asset)
        : reading.items.length
          ? btn("start", "Create network inspection")
          : "") +
      (!state.feed && year(state.t) === 2018
        ? btn("recorded", "Compare with recorded leaks", false)
        : ""),
  );
  if ($("start"))
    $("start").onclick = () =>
      active.length ? selectAsset(active[0].asset) : newOrder("Network");
  if ($("recorded")) $("recorded").onclick = () => jump(state.t, "recorded");
}
function notes(value = "") {
  return (
    '<label>Inspection notes <small>· optional</small><textarea id="notes" maxlength="1000" placeholder="Landmark, crew or findings">' +
    esc(value) +
    "</textarea></label>"
  );
}
function reportForm(asset = "", prior = null) {
  openBox(
    "Report a leak",
    '<p>Choose the L-Town pipe and describe what you saw. This adds an open work order to the field queue.</p><form id="report"><div class="two"><label>Pipe ID<input id="asset" list="pipes" required placeholder="e.g. p673" value="' +
      esc(asset) +
      '" autocomplete="off"><datalist id="pipes">' +
      Object.keys(graph.links)
        .filter((k) => pipe(k).kind === "pipe")
        .map((k) => '<option value="' + k + '">' + ends(k) + "</option>")
        .join("") +
      '</datalist></label><label>Observed at<input type="datetime-local" required id="observed" min="2018-01-01T00:00" max="' +
      local() +
      '" value="' +
      local() +
      '"></label></div><div id="preview" class="muted">Use the map or search by pipe ID.</div><label>What did you see?<select id="condition" required><option value="">Choose an observation</option><option value="Burst">Burst or uncontrolled flow · Emergency</option><option value="Heavy leak">Heavy leak · High</option><option value="Steady leak">Steady leak · Medium</option><option value="Seepage">Seepage · Low</option></select></label><label>Loss rate in m³/h <small>· only if measured</small><input id="rate" type="number" step="any" min="0.00001" max="100000" placeholder="Leave blank if unknown"></label>' +
      notes() +
      '<button class="primary wide">Save report &amp; show priority</button></form>',
    "form",
  );
  const check = () => {
    let k = $("asset").value.trim().toLowerCase();
    $("preview").textContent =
      pipe(k)?.kind === "pipe"
        ? ends(k) + " · " + fmt(pipe(k).length) + " m"
        : "Use the map or search by pipe ID.";
  };
  $("asset").oninput = check;
  check();
  if (prior) {
    $("heading").textContent = "Update report · " + asset;
    $("body").querySelector("p").textContent =
      "Change the condition or measured rate. The first observation time stays the same.";
    $("asset").disabled = true;
    $("observed").value = iso(prior.t);
    $("observed").disabled = true;
    $("condition").value = prior.observation;
    $("notes").value = prior.notes;
    $("rate").value = prior.rate ?? "";
    $("report").querySelector("button").textContent = "Update priority";
  }
  $("report").onsubmit = async (e) => {
    e.preventDefault();
    let input = {
      asset: $("asset").value.toLowerCase().trim(),
      observed: $("observed").value,
      observation: $("condition").value,
      rate: $("rate").value ? Number($("rate").value) : null,
      notes: $("notes").value,
    };
    let result = await api(
      prior ? "reports/" + prior.id : "reports",
      input,
      prior ? "PATCH" : "POST",
    );
    await refresh();
    await openField();
    message(
      result.level +
        " · " +
        result.asset +
        " " +
        (prior ? "updated." : "added to the field queue."),
    );
  };
}
$("add").onclick = () => reportForm();
function newOrder(k) {
  const prior = sameOrder(k);
  if (prior) return editOrder(prior.id);
  const input = { feed: state.feed, t: state.t, mode: state.mode, asset: k };
  openBox(
    "Inspect " + k,
    "<p>" +
      esc(date(input.t)) +
      " · " +
      (input.feed ? "Sensor data" : "Simulated archive") +
      "</p><p>This saves an inspection request on this laptop. No external message is sent.</p>" +
      notes() +
      btn("save", "Save work order"),
    "form",
  );
  $("save").onclick = async () => {
    let result = await api("orders", { ...input, notes: $("notes").value });
    await refresh();
    closeBox();
    render();
    message(
      "Work order #" + result.id + " saved. Open Work orders to track it.",
    );
  };
}
function editOrder(id) {
  let o = orders.find((r) => r.id === id);
  if (!o) return message("Refresh to see the latest order.", true);
  openBox(
    "Work order #" + o.id + " · " + o.asset,
    "<p>" +
      esc(o.details) +
      "</p><p>" +
      esc(date(o.t)) +
      " · " +
      (o.mode === "field"
        ? "Field report"
        : o.feed
          ? "Imported readings"
          : "Archive replay") +
      '</p><label>Inspection status<select id="status">' +
      ["Open", "In progress", "Closed"]
        .map(
          (s) =>
            "<option " +
            (s === o.status ? "selected" : "") +
            ">" +
            s +
            "</option>",
        )
        .join("") +
      "</select></label>" +
      notes(o.notes) +
      "<p>Closing a field report clears it from the active queue. Archive and sensor readings remain unchanged.</p>" +
      btn("save", "Save status") +
      btn("view", "Return to location", false) +
      (o.mode === "field" && o.status !== "Closed"
        ? btn("revise", "Update leak severity", false)
        : ""),
    "form",
  );
  if ($("revise"))
    $("revise").onclick = () =>
      reportForm(o.asset, {
        ...reports.find((r) => r.id === o.id),
        notes: $("notes").value,
      });
  $("save").onclick = async () => {
    let status = $("status").value;
    await api("orders/" + o.id, { status, notes: $("notes").value }, "PATCH");
    await refresh();
    closeBox();
    await show(state);
    message("Work order #" + o.id + " · " + status);
  };
  $("view").onclick = async () => {
    if (o.mode === "field") await openField();
    else await jump(o.t, o.mode, o.feed);
    if (o.asset !== "Network") locate(o.asset);
  };
}
async function workBox() {
  pause();
  await refresh();
  openBox(
    "Work orders",
    '<p>Field reports create orders automatically. Archive inspections are tracked separately.</p><div id="list"></div>' +
      btn("field", "Show open field reports", false),
    "orders",
  );
  const positions = new Map(reports.map((r, i) => [r.id, i]));
  let order = [...orders].sort(
    (a, b) =>
      Number(a.status === "Closed") - Number(b.status === "Closed") ||
      (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity),
  );
  $("list").innerHTML =
    order
      .map(
        (o) =>
          '<button class="result" data-id="' +
          o.id +
          '"><span>#' +
          o.id +
          " · " +
          o.asset +
          "<small>" +
          esc(o.details) +
          "</small><small>" +
          date(o.t) +
          " · " +
          (o.mode === "field" ? "Field" : o.feed ? "Imported" : "Archive") +
          "</small></span><span>" +
          o.status +
          "</span></button>",
      )
      .join("") ||
    "<p>No work orders yet. Report a leak or choose a pipe on the map.</p>";
  $("list")
    .querySelectorAll("button")
    .forEach((b) => (b.onclick = () => editOrder(Number(b.dataset.id))));
  $("field").onclick = () => openField();
}
$("work").onclick = workBox;
async function historyBox() {
  pause();
  const isField = field();
  let records = isField
    ? reports.filter((r) => !state.year || year(r.t) === state.year)
    : await getEvents();
  openBox(
    "Alert history",
    "<p>" +
      (isField
        ? "Reported leaks, including closed orders."
        : "Showing " +
          (state.feed ? esc(src().name) : year(state.t)) +
          " · " +
          (ai() ? "Sensor AI" : "Recorded leaks") +
          ". Open an incident at its highest rate.") +
      '</p><label>Priority<select id="severity"><option value="">All priorities</option><option>Emergency</option><option>High</option><option>Medium</option><option>Low</option></select></label><div id="list"></div>',
    "events",
  );
  function draw() {
    let picked = $("severity").value;
    $("list").innerHTML =
      records
        .map((e, i) => {
          let l = isField
            ? e.level
            : e.peak >= 20
              ? "Emergency"
              : e.peak >= 12
                ? "High"
                : e.peak >= 6
                  ? "Medium"
                  : "Low";
          if (picked && picked !== l) return "";
          let title = isField
            ? e.asset + " · " + e.observation
            : e.asset + " · " + fmt(e.peak) + " m³/h";
          return (
            '<button class="result" data-event="' +
            i +
            '"><span>' +
            title +
            "<small>" +
            date(isField ? e.t : e.at) +
            (isField ? " · " + e.status : "") +
            "</small></span>" +
            tag(l) +
            icon("right") +
            "</button>"
          );
        })
        .join("") || "<p>No matching incidents for this selection.</p>";
    $("list")
      .querySelectorAll("button")
      .forEach(
        (b) =>
          (b.onclick = async () => {
            let e = records[b.dataset.event];
            if (isField) return editOrder(e.id);
            await jump(e.at);
            if (!ai()) locate(e.asset);
          }),
      );
  }
  $("severity").onchange = draw;
  draw();
}
$("events").onclick = historyBox;
const archiveAI = async (y) => {
  let best = (await api("events?mode=ai")).find((e) => year(e.start) === y);
  return jump(
    best?.at ?? sources.find((s) => !s.id && year(s.first) === y).last,
    "ai",
    0,
  );
};
function picker() {
  pause();
  const years = Array.from(
    { length: Math.max(2026, new Date().getFullYear()) - 2017 },
    (_, i) => i + 2018,
  );
  openBox(
    "Choose a year",
    '<p>2018 includes recorded leaks. 2019 has sensor estimates only. Later years use your reports or measurements.</p><div class="choices">' +
      years
        .map(
          (y) =>
            '<button data-y="' +
            y +
            '">' +
            y +
            "<small>" +
            (y === 2018
              ? "Benchmark"
              : y === 2019
                ? "Sensor AI"
                : reports.filter((r) => year(r.t) === y).length + " reports") +
            "</small></button>",
        )
        .join("") +
      '</div><div id="period"></div>' +
      btn("all", "All open field reports", false),
    "time",
  );
  function choose(y) {
    document
      .querySelectorAll("[data-y]")
      .forEach((b) => b.classList.toggle("chosen", Number(b.dataset.y) === y));
    let files = sources.filter(
      (s) => s.id && year(s.first) <= y && year(s.last) >= y,
    );
    let isData = y <= 2019;
    let t =
      !field() && !state.feed && year(state.t) === y
        ? state.t
        : y === 2018
          ? firstCase
          : null;
    $("period").innerHTML =
      '<div class="box">' +
      (isData
        ? "<h3>" +
          y +
          ' · L-Town archive</h3><p>Choose a five-minute reading or jump to an alert.</p><input aria-label="Archive date and time" id="stamp" type="datetime-local" min="' +
          y +
          '-01-01T00:00" max="' +
          y +
          '-12-31T23:55" step="300" value="' +
          (t ? iso(t) : y + "-01-01T00:00") +
          '">' +
          btn("goto", "View reading") +
          btn(
            "featured",
            y === 2018 ? "Open four-leak incident" : "Show peak AI alert",
            false,
          )
        : "<h3>" +
          y +
          " · Field observations</h3><p>No benchmark readings for " +
          y +
          ". Add a report for a known pipe or use your own sensor measurements.</p>" +
          btn("newField", "Report a leak")) +
      btn("yr", "Open " + y + " field queue", false) +
      files
        .map((s) => btn("file" + s.id, "View " + esc(s.name), false))
        .join("") +
      link("newFile", "Add sensor readings", "upload") +
      "</div>";
    $("yr").onclick = () => openField(y);
    $("newFile").onclick = sourceBox;
    files.forEach(
      (s) =>
        ($("file" + s.id).onclick = () =>
          jump(Math.min(s.last, epoch(y + "-12-31T23:55")), "ai", s.id)),
    );
    if (!isData) {
      $("newField").onclick = () => {
        reportForm();
        if (y < new Date().getFullYear()) {
          $("observed").value = "";
          $("observed").min = y + "-01-01T00:00";
          $("observed").max = y + "-12-31T23:59";
          $("heading").textContent = "Report a leak in " + y;
        }
      };
      return;
    }
    $("goto").onclick = () => {
      let v = $("stamp");
      if (!v.value || !v.checkValidity() || epoch(v.value) % 300)
        return message("Choose a valid five-minute time in " + y + ".", true);
      jump(
        epoch(v.value),
        y === 2019 || (!state.feed && ai() && year(state.t) === 2018)
          ? "ai"
          : "recorded",
        0,
      );
    };
    $("featured").onclick = () =>
      y === 2018 ? jump(firstCase, "recorded", 0) : archiveAI(y);
  }
  document
    .querySelectorAll("[data-y]")
    .forEach((b) => (b.onclick = () => choose(Number(b.dataset.y))));
  choose(field() ? state.year || new Date().getFullYear() : year(state.t));
  $("all").onclick = () => openField();
}
$("time").onclick = () => (state.feed > 0 ? fileTime() : picker());
function fileTime() {
  const s = src();
  openBox(
    "Sensor reading",
    "<p>" +
      esc(s.name) +
      " · " +
      date(s.first) +
      " to " +
      date(s.last) +
      '</p><input aria-label="Reading date and time" id="stamp" type="datetime-local" min="' +
      iso(s.first) +
      '" max="' +
      iso(s.last) +
      '" step="300" value="' +
      iso(state.t) +
      '">' +
      btn("goto", "View reading") +
      btn("latest", "Show latest reading", false) +
      btn("years", "Choose another year", false),
  );
  $("goto").onclick = () => {
    let v = $("stamp");
    if (!v.value || !v.checkValidity())
      return message("Choose an available time.", true);
    jump(epoch(v.value));
  };
  $("latest").onclick = () => jump(s.last);
  $("years").onclick = picker;
}
function sourceBox() {
  let compare = !state.feed && year(state.t) === 2018 ? state.t : firstCase;
  openBox(
    "What would you like to see?",
    '<button class="result" id="ops"><span>Field reports<small>Inspect open reports from any year. No spreadsheet needed.</small></span>' +
      icon("right") +
      '</button><button class="result" id="recorded"><span>Recorded leaks · 2018<small>Pipe IDs and loss rates from the simulated benchmark.</small></span>' +
      icon("right") +
      '</button><button class="result" id="predict"><span>Sensor AI · 2018<small>Estimate a leak from sensors at ' +
      date(compare) +
      ".</small></span>" +
      icon("right") +
      '</button><button class="result" id="second"><span>Sensor AI · 2019<small>Open the largest estimate from the next year.</small></span>' +
      icon("right") +
      "</button>" +
      sources
        .filter((s) => s.id)
        .map(
          (s) =>
            '<button class="result" data-load="' +
            s.id +
            '"><span>' +
            esc(s.name) +
            "<small>" +
            s.count +
            " readings · Last " +
            date(s.last) +
            "</small></span>" +
            icon("right") +
            "</button>",
        )
        .join("") +
      '<details id="advanced"><summary>Advanced · Add sensor measurements</summary><p>Only use this if you have a spreadsheet of all 38 L-Town sensor inputs. A CSV is a plain text table. For one known pipe, use Report leak.</p><div class="flex"><a href="/api/template.csv">1. Download blank CSV</a>' +
      (!field()
        ? '<a href="/api/clean.csv?feed=' +
          state.feed +
          "&t=" +
          state.t +
          '">See current readings</a>'
        : "") +
      '</div><p>2. Keep the column names. Add one row every five minutes, with dates like 2026-01-31 18:05:00. Do not include known leak rates.</p><form id="upload"><label>3. Name this set of readings<input name="name" maxlength="52" required placeholder="Choose a name"></label><label>4. Select your file<input name="file" type="file" accept=".csv" required></label><p>Reuse a name only to append consecutive rows. Files stay on this computer.</p><button class="wide primary">Check readings &amp; run AI</button></form></details>',
    "source",
  );
  $("ops").onclick = () => openField();
  $("recorded").onclick = () => jump(compare, "recorded", 0);
  $("predict").onclick = () => jump(compare, "ai", 0);
  $("second").onclick = () => archiveAI(2019);
  document.querySelectorAll("[data-load]").forEach(
    (b) =>
      (b.onclick = () => {
        let s = sources.find((s) => s.id === Number(b.dataset.load));
        jump(s.last, "ai", s.id);
      }),
  );
  $("upload").onsubmit = async (e) => {
    e.preventDefault();
    let form = e.target,
      button = form.querySelector("button");
    button.disabled = true;
    button.textContent = "Checking readings…";
    try {
      let result = await api("ingest", new FormData(form));
      await refresh();
      await jump(result.last, "ai", result.id);
      if (result.emergency && result.estimate < 20)
        notify(
          "Earlier emergency in this file · " +
            date(result.peak_time) +
            " · " +
            fmt(result.peak) +
            " m³/h",
          () => jump(result.peak_time, "ai", result.id),
        );
      message(
        result.inserted +
          " readings added. " +
          (result.peak > 15
            ? "Peak estimate " + fmt(result.peak) + " m³/h. See Alert history."
            : "No estimate above 15 m³/h."),
      );
    } finally {
      button.disabled = false;
      button.textContent = "Check readings & run AI";
    }
  };
}
$("source").onclick = sourceBox;
$("help").onclick = () =>
  openBox(
    "How priority works",
    "<p>These are project settings for L-Town. Verify them locally before using them for field decisions.</p>" +
      ["Emergency", "High", "Medium", "Low"]
        .map(
          (l, i) =>
            '<div class="flex">' +
            tag(l) +
            "<span>" +
            [
              "20 m³/h or more · Burst",
              "12 to under 20 · Heavy leak",
              "6 to under 12 · Steady leak",
              "Under 6 · Seepage",
            ][i] +
            "</span></div>",
        )
        .join("") +
      "<p>Each level has a 25-point band from 1–25 for Low to 76–100 for Emergency. The stronger of the reported condition and measured rate sets the band. Rate adds up to 15 points, duration up to 6 and adjacent links up to 3. A missing rate adds zero points.</p><p>Sensor AI raises a single alert above 15 m³/h. It lists pipes to check from the strongest pressure shortfall outward. Distance is measured along pipes. These are possible locations for one event.</p>" +
      btn("ok", "Got it"),
  );
$("help").addEventListener("click", () => {
  $("ok").onclick = closeBox;
});
$("guide").onclick = () => {
  openBox(
    "Using AquaSense",
    "<h3>1 · Start with the first pipe</h3><p>The opening view is a simulated event from 2018. Choose Locate pipe to see its endpoints, estimated impact and next steps.</p><h3>2 · Watch the alert appear</h3><p>Choose Replay onset to go back 15 minutes. The replay pauses at the emergency. Use the sound button for a chime.</p><h3>3 · Track the response</h3><p>Create an inspection order. Use Work orders to update it. For a new observation, choose Report leak and enter the pipe ID. All records stay on this laptop.</p><h3>4 · Compare the model</h3><p>Compare with AI hides the known leak labels and ranks possible inspection locations. The map represents pipe connections, without street addresses.</p>" +
      btn("home", "Open four-leak incident"),
  );
  $("home").onclick = () => jump(firstCase, "recorded", 0);
};
$("overview").onclick = () => {
  closeBox();
  clearPick();
  window.scrollTo({ top: 0, behavior: "smooth" });
};
function notify(text, open) {
  $("incoming").hidden = false;
  $("incoming").innerHTML =
    '<div class="flex"><b>' +
    esc(text) +
    '</b><div class="row"><button id="inspectNow">View</button><button class="icon" id="hideNotice" aria-label="Dismiss">' +
    icon("x") +
    "</button></div></div>";
  $("hideNotice").onclick = () => ($("incoming").hidden = true);
  $("inspectNow").onclick = () => {
    $("incoming").hidden = true;
    open();
  };
  chime();
}
// Poll the local database for readings submitted through the API and reports from other tabs.
async function poll() {
  if (loading || $("dialog").open || run) return;
  const changes = await api("updates");
  if (!watch) {
    watch = changes;
    const sensor = changes.sensors.find(
      (s) => s.rate >= 20 && s.id !== state.feed,
    );
    if (sensor)
      notify(
        "Last sensor reading above emergency threshold · " +
          sensor.name +
          " · " +
          date(sensor.t),
        () => jump(sensor.t, "ai", sensor.id),
      );
    return;
  }
  if (
    changes.revision !== watch.revision ||
    (field() && Date.now() - lastRefresh > 60000)
  ) {
    const old = reports
      .filter((r) => r.status !== "Closed" && r.level === "Emergency")
      .map((r) => r.id);
    await refresh();
    const alarm = reports.find(
      (r) =>
        r.level === "Emergency" && r.status !== "Closed" && !old.includes(r.id),
    );
    if (field()) await show(state, false);
    else render();
    if (alarm && (!field() || (state.year && state.year !== year(alarm.t))))
      notify("Field emergency · " + alarm.asset, () => openField());
  }
  for (let s of changes.sensors) {
    let past = watch.sensors.find((e) => e.id === s.id);
    if (past?.t === s.t) continue;
    let follow = state.feed === s.id && state.t === past?.t;
    sources = await api("sources");
    if (follow) await show({ ...state, t: s.t }, false);
    if (s.rate < 20 && (!past || s.t > past.t + 300) && state.feed !== s.id) {
      const recent = (await api("events?mode=ai&feed=" + s.id)).find(
        (e) => e.alarm && e.alarm > (past?.t || 0),
      );
      if (recent)
        notify(
          "Emergency in new readings · " + s.name + " · " + date(recent.alarm),
          () => jump(recent.alarm, "ai", s.id),
        );
    } else if (
      s.rate >= 20 &&
      !(past?.rate >= 20) &&
      !(state.feed === s.id && state.t === s.t)
    )
      notify(
        "Sensor emergency · " + s.name + " · " + fmt(s.rate) + " m³/h",
        () => jump(s.t, "ai", s.id),
      );
  }
  watch = changes;
}
async function init() {
  const g = await api("graph");
  initMap(g);
  await refresh();
  const saved = JSON.parse(localStorage.getItem("aqua-view") || "null");
  let next = saved || state;
  if (next.feed > 0) {
    let source = sources.find((s) => s.id === next.feed);
    next = source ? { ...next, t: source.last } : state;
  }
  try {
    await show(next);
  } catch {
    await jump(firstCase, "recorded", 0);
  }
  await poll();
  const existing = reports.find(
    (r) => r.status !== "Closed" && r.level === "Emergency",
  );
  if (existing && (!field() || (state.year && state.year !== year(existing.t))))
    notify("Open field emergency · " + existing.asset, () => openField());
  setInterval(
    () =>
      poll().catch(() => {
        $("sourceName").textContent =
          "Connection interrupted · Check the local server and refresh";
      }),
    5000,
  );
}
init().catch((e) => {
  message(e.message, true);
  $("sourceName").textContent =
    "Could not load data. Check START.bat and refresh.";
});
