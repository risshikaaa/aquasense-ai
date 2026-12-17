const $ = (id) => document.getElementById(id);
const paths = {
  map: "M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zm6-2v16m6-14v16",
  list: "M9 6h12M9 12h12M9 18h12M3 5l1 1 2-2M3 11l1 1 2-2M3 17l1 1 2-2",
  book: "M5 3h14v18H5zM8 8h8M8 12h8M8 16h4",
  ext: "M6 18L18 6M7 6h11v11",
  plus: "M4 12h16M12 4v16",
  x: "M6 6l12 12M6 18L18 6",
  pin: "M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  calendar: "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2",
  search: "M17 10a7 7 0 1 0-14 0a7 7 0 1 0 14 0M15 15l6 6",
  moon: "M20.9 14A9 9 0 0 1 10 3.1 9 9 0 1 0 20.9 14Z",
  sun: "M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
  layers: "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  expand: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  fit: "M12 5a7 7 0 1 0 0 14 7 7 0 1 0 0-14M12 2v5m0 10v5M2 12h5m10 0h5",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  right: "M9 5l7 7-7 7",
  info: "M12 9V8m0 8v-5M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20",
  download: "M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5",
  mute: "M3 3l18 18M5 8v7l-2 3h13m3-5v-3a7 7 0 0 0-10-6m1 17h4",
  bell: "M5 16v-4a7 7 0 1 1 14 0v4l2 2v1H3v-1zM10 22h4M12 3V2M3 4l-1 2m19-2 1 2",
};
const icon = (k) =>
  '<i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  paths[k] +
  '"/></svg></i>';
document
  .querySelectorAll("[data-i]")
  .forEach((i) => (i.outerHTML = icon(i.dataset.i)));
const page = demoRoute.slice(1) || "map",
  params = new URLSearchParams(location.search);
const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const tone = (r) =>
  "var(--" +
  { Emergency: "loss", High: "high", Medium: "med", Low: "low" }[r.level] +
  ")";
const badge = (r) =>
  '<span class="badge" style="--tone:' + tone(r) + '">' + r.level + "</span>";
const ring = (r) =>
  '<div class="ring" style="--tone:' +
  tone(r) +
  ";--n:" +
  r.score +
  '">' +
  r.score +
  "<small> / 100</small></div>";
const date = (s) =>
  new Date(s.slice(0, 10) + "T00:00:00Z").toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const when = (r) =>
  date(r.date || r.observed) +
  (r.origin ? "" : " · " + r.observed.slice(11, 16) + " IST");
const point = (p) => p.map((x) => x.toFixed(5)).join(", ");
const btn = (act, text, cls = "") =>
  '<button type="button" class="' +
  cls +
  '" data-act="' +
  act +
  '">' +
  text +
  "</button>";
const url = (path, fields = {}) =>
  "/aquasense-ai" + path + "/?" + new URLSearchParams({ year: $("year").value, ...fields });
const visit = (r) =>
  url("/map", {
    line: r.line,
    ...(r.origin ? { ref: r.origin } : { task: r.id }),
  });
const by = (i) => data.rows[i],
  index = (r) => data.rows.indexOf(r);
const isActive = (r) => r.status !== "Closed";
const period = (r) =>
  $("year").value === "all" || r.date?.startsWith($("year").value);
const applicable = (r) => !r.origin || period(r);
const queue = () => data.rows.filter((r) => applicable(r) && isActive(r));
const rank = (r) => queue().indexOf(r) + 1;
const source = (r) =>
  '<a rel="noopener" target="_blank" href="' +
  esc(r.source) +
  '">Read source ↗</a>';
const desc = (r) =>
  r.origin
    ? "Preventive check · " + r.area
    : r.condition + (r.rate ? " · " + r.rate + " m³/h" : " · Rate unknown");
const mark = (r) => (r.origin ? r.ward : lines[r.line].area);
const summary = (r) =>
  '<span class="muted">' + r.line + " · " + esc(mark(r)) + "</span>";
const rankLabel = (r) => (r.origin ? "Preventive" : "Field report");
let data,
  lines,
  wards,
  roads,
  map,
  selected,
  chosen,
  markers,
  overlay,
  basemap,
  sound,
  oldAlarm = "",
  group = params.get("tab") || "Active",
  search = "",
  severity = "",
  focusCase = null;
function toast(x) {
  if ($("dialog").open) {
    $("err").textContent = x;
    $("err").hidden = false;
    return;
  }
  $("toast").textContent = x;
  $("toast").hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => ($("toast").hidden = true), 4200);
}
window.onunhandledrejection = (e) => {
  toast(e.reason.message);
  console.error(e.reason);
};
async function api(path, body, method = "POST") {
  let r = await fetch(
    path,
    body
      ? {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  let v = await r.json();
  if (!r.ok) throw Error(v.error || "Local server unavailable");
  return v;
}
function box(title, body) {
  $("dh").textContent = title;
  $("content").innerHTML = body;
  $("err").hidden = true;
  if (!$("dialog").open) $("dialog").showModal();
  $("dialog").scrollTop = 0;
}
const closeBox = () => $("dialog").close();
$("close").onclick = closeBox;
function setTheme() {
  let dark = document.documentElement.dataset.theme === "dark";
  $("theme").innerHTML = icon(dark ? "sun" : "moon");
  if (map) paint();
}
$("theme").onclick = () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem("aqua-theme", root.dataset.theme);
  setTheme();
};
setTheme();
function ding() {
  if (!sound) return;
  [655, 878].forEach((f, i) => {
    let start = sound.currentTime + 0.2 * i,
      o = sound.createOscillator(),
      gain = sound.createGain();
    o.frequency.value = f;
    gain.gain.setValueAtTime(0.1, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
    o.connect(gain);
    gain.connect(sound.destination);
    o.start(start);
    o.stop(start + 0.19);
  });
}
$("sound").onclick = async () => {
  if (sound) {
    await sound.close();
    sound = null;
  } else {
    sound = new AudioContext();
    await sound.resume();
    ding();
  }
  $("sound").innerHTML = icon(sound ? "bell" : "mute");
  $("sound").title = sound ? "Mute emergency sound" : "Enable emergency sound";
  $("sound").setAttribute("aria-label", $("sound").title);
  toast(sound ? "Emergency sound on for this tab" : "Visual alerts stay on");
};
function alarm() {
  const a = data.rows.filter(
    (r) => !r.origin && r.level === "Emergency" && isActive(r),
  );
  const ids = a.map((r) => r.id).join("-");
  if (ids && ids !== oldAlarm) ding();
  oldAlarm = ids;
  $("emergency").hidden = !a.length;
  if (a.length)
    $("emergency").innerHTML =
      '<div class="row"><b>' +
      a.length +
      " emergency " +
      (a.length === 1 ? "report" : "reports") +
      " · Inspect " +
      a[0].line +
      " first near " +
      esc(a[0].location) +
      "</b>" +
      btn("detail:" + index(a[0]), "Review now " + icon("arrow")) +
      "</div>";
}
function factors(r) {
  return (
    '<div class="factors" style="--tone:' +
    tone(r) +
    '">' +
    Object.entries(r.parts)
      .map(
        ([k, v], i) =>
          '<div class="factor"><span>' +
          k +
          '</span><div class="rail"><b style="width:' +
          (100 * v) /
            {
              "Reported impact": 40,
              "Report recency": 25,
              "Follow-up needed": 20,
              "Map proximity": 15,
              "Severity band": 76,
              "Measured rate": 16,
              "Elapsed time": 8,
            }[k] +
          '%"></b></div><strong>' +
          v +
          "</strong></div>",
      )
      .join("") +
    "</div>"
  );
}
function sidebar() {
  const q = queue(),
    r = q[0],
    n = q.filter((r) => !r.origin).length;
  $("side").innerHTML =
    (r
      ? '<div class="pad current"><div class="row" style="margin:0"><span class="caption">' +
        (n ? "Inspect first" : "First preventive check") +
        "</span>" +
        badge(r) +
        '</div><div class="row"><div><h2>' +
        esc(r.location) +
        "</h2>" +
        summary(r) +
        "</div>" +
        ring(r) +
        "</div><p>" +
        (r.origin
          ? "A " +
            r.impact.toLowerCase() +
            " report in " +
            esc(r.area) +
            " prompted this check. This line is a nearby candidate only."
          : esc(desc(r)) + " · " + when(r)) +
        "</p>" +
        btn(
          "detail:" + index(r),
          "Review " + r.line + " " + icon("arrow"),
          "primary",
        ) +
        "</div>"
      : '<div class="pad"><h2>No ranked pipes</h2><p class="desc">No active reports or suitable map matches for this period. Try another year or add an observation.</p></div>') +
    '<div class="row next"><h3>Next inspections</h3><small>' +
    q.length +
    " in queue</small></div><div>" +
    q
      .slice(1, 5)
      .map(
        (x, i) =>
          '<button class="short" data-act="focus:' +
          index(x) +
          '" style="--tone:' +
          tone(x) +
          '"><span class="num">' +
          (i + 2) +
          "</span><span><strong>" +
          esc(x.location) +
          "</strong><small>" +
          x.line +
          " · " +
          rankLabel(x) +
          '</small></span><b style="color:var(--tone)">' +
          x.score +
          "/100</b>" +
          icon("right") +
          "</button>",
      )
      .join("") +
    '</div><div class="linkrow"><a class="btn" href="' +
    url("/priorities") +
    '">View inspection priorities ' +
    icon("arrow") +
    "</a></div>";
}
function board() {
  const all = data.rows.filter(applicable),
    list = all.filter((r) =>
      group === "Closed"
        ? !isActive(r)
        : isActive(r) && (group === "Active" || group === r.kind),
    );
  const q = queue(),
    r = q[0];
  $("board").innerHTML =
    (r
      ? '<div class="feature" style="--tone:' +
        tone(r) +
        '">' +
        ring(r) +
        '<div><span class="caption">#1 · ' +
        rankLabel(r) +
        " · " +
        r.level +
        "</span><h2>" +
        esc(r.location) +
        "</h2>" +
        summary(r) +
        '<p class="muted">' +
        esc(desc(r)) +
        "</p></div>" +
        factors(r) +
        btn("detail:" + index(r), "Review pipe " + icon("arrow"), "primary") +
        "</div>"
      : "") +
    '<div class="row filters"><div class="tabs">' +
    ["Active", "Field", "Planning", "Closed"]
      .map((g) =>
        btn(
          "group:" + g,
          {
            Active: "Queue",
            Field: "Field",
            Planning: "Preventive",
            Closed: "Closed",
          }[g] +
            " " +
            all.filter((x) =>
              g === "Closed"
                ? !isActive(x)
                : isActive(x) && (g === "Active" || x.kind === g),
            ).length,
          g === group ? "on" : "",
        ),
      )
      .join("") +
    '</div><div class="actions"><input id="filter" type="search" aria-label="Search inspections" placeholder="Search ID, street or crew" value="' +
    esc(search) +
    '"><select id="severity" aria-label="Filter risk"><option value="">All risk levels</option><option>Emergency</option><option>High</option><option>Medium</option><option>Low</option></select></div></div><div class="card tableWrap" id="results"></div><div class="tip">Open field reports come first across all years. The year filter applies to public reports. A preventive score ranks follow-up checks near a report area. It is not a leak probability or a current emergency.</div>';
  const draw = () => {
    let filtered = list.filter(
      (x) =>
        (x.level === severity || !severity) &&
        [
          x.line,
          x.area,
          x.ward,
          x.location,
          x.crew,
          x.condition,
          lines[x.line].name,
        ]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    );
    $("results").innerHTML = filtered.length
      ? "<table><thead><tr><th>Rank</th><th>Pipe & location</th><th>Reason</th><th>Risk index</th><th>Priority</th><th>Work status</th><th>Action</th></tr></thead><tbody>" +
        filtered
          .map(
            (x) =>
              '<tr data-act="detail:' +
              index(x) +
              '" style="--tone:' +
              tone(x) +
              '"><td><span class="num">' +
              (rank(x) || "–") +
              "</span></td><td><b>" +
              x.line +
              "</b><small>" +
              esc(x.location) +
              "</small></td><td>" +
              esc(x.condition) +
              "<small>" +
              rankLabel(x) +
              " · " +
              when(x) +
              '</small></td><td><span class="risk"><span class="rail"><b style="width:' +
              x.score +
              '%"></b></span>' +
              x.score +
              "/100</span></td><td>" +
              badge(x) +
              "</td><td>" +
              x.status +
              "<small>" +
              esc(x.crew) +
              "</small></td><td>" +
              btn("detail:" + index(x), "Review") +
              "</td></tr>",
          )
          .join("") +
        "</tbody></table>"
      : '<div class="pad muted">No matching inspections. An emergency appears here when a burst or a measured loss of at least 20 m³/h is reported.</div>';
  };
  $("severity").value = severity;
  $("severity").onchange = (e) => {
    severity = e.target.value;
    draw();
  };
  $("filter").oninput = (e) => {
    search = e.target.value;
    draw();
  };
  draw();
}
function news() {
  let news = data.articles.filter(period);
  $("stories").innerHTML =
    '<div class="tip"><strong>' +
    news.length +
    ' published records</strong> · Dates refer to publication. These are selected public reports, including repairs and supply notices. Their current status is unknown unless checked locally.</div><div class="news">' +
    news
      .map((r) => {
        let id = data.articles.indexOf(r) + 1;
        let candidate = data.rows.find((x) => x.origin === id);
        return (
          '<article class="card"><div class="row"><span class="caption">' +
          date(r.date) +
          "</span><small>" +
          r.outcome +
          "</small></div><h2>" +
          esc(r.area) +
          '</h2><div class="muted">' +
          esc(r.note) +
          '</div><div class="actions">' +
          source(r) +
          (candidate
            ? btn("detail:" + index(candidate), "Nearby line " + icon("right"))
            : r.centre
              ? '<a class="btn" href="' +
                url("/map", { area: id }) +
                '">View area</a>'
              : "<small>No local point</small>") +
          "</div></article>"
        );
      })
      .join("") +
    "</div>";
}
function details(r) {
  let a = lines[r.line],
    explanation = r.origin
      ? '<div class="tip">Area-based suggestion · ' +
        r.gap +
        " m from the reference point for " +
        esc(r.area) +
        ". The report does not identify this line.</div><p>" +
        esc(r.note) +
        " " +
        source(r) +
        "</p>"
      : "<p>" + esc(desc(r)) + " · " + when(r) + "</p>";
  box(
    r.line + " · " + r.location,
    '<div class="row"><div>' +
      badge(r) +
      '<h3 style="margin-top:8px">' +
      (rank(r) ? "#" + rank(r) + " in queue" : "Closed") +
      " · " +
      rankLabel(r) +
      "</h3><small>" +
      when(r) +
      "</small></div>" +
      ring(r) +
      "</div>" +
      explanation +
      '<div><div class="caption">Mapped section · ' +
      a.length.toLocaleString() +
      " m</div><p>" +
      esc(a.name) +
      "</p><p>" +
      esc(r.location) +
      " · " +
      esc(mark(r)) +
      " " +
      (r.origin ? "ward" : "line area") +
      '</p><a target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=' +
      r.site[0] +
      "&mlon=" +
      r.site[1] +
      "#map=17/" +
      r.site.join("/") +
      '">' +
      point(r.site) +
      " ↗</a><small> · " +
      (r.origin ? "Reference on line" : "Selected map point") +
      "</small></div>" +
      factors(r) +
      "<p>" +
      (r.origin
        ? "Use this score to plan a verification visit. Confirm the asset locally before any work."
        : "Check the reported location and record the inspection outcome.") +
      "</p>" +
      (r.notes
        ? "<p><b>" + esc(r.crew || "Notes") + "</b> · " + esc(r.notes) + "</p>"
        : "") +
      '<div class="grid">' +
      btn("focus:" + index(r), "Locate on map " + icon("pin")) +
      btn(
        "manage:" + index(r),
        r.id ? "Update work order" : "Start inspection",
        "primary",
      ) +
      "</div>" +
      (r.origin
        ? btn("log:" + index(r), "Log a separate field observation", "wide")
        : ""),
  );
}
function editor(r, loc, origin) {
  const existing = r?.id,
    plan = r?.origin,
    chosenLine = r?.line || loc?.line || "";
  let site = loc?.site || r?.site || null;

  box(
    existing
      ? "Update " + chosenLine
      : plan
        ? "Inspect " + chosenLine
        : "Report a leak",
    '<form id="entry">' +
      (plan
        ? '<div class="tip">Preventive task at ' +
          esc(r.location) +
          ". A field observation is needed to confirm a leak.</div>"
        : '<label>Mapped line ID<input id="line" placeholder="Choose a BLR line or search by street" list="lineNames" autocomplete="off" value="' +
          chosenLine +
          '" ' +
          (existing ? "disabled" : "") +
          ' required></label><datalist id="lineNames">' +
          Object.entries(lines)
            .map(
              ([id, l]) =>
                '<option value="' +
                id +
                '">' +
                esc(l.area + " · " + (l.street || l.name)) +
                "</option>",
            )
            .join("") +
          "</datalist>" +
          '<p id="refPoint"></p><label>Street or landmark<input id="land" required maxlength="120" placeholder="Where did you see the leak?" value="' +
          esc(existing ? r.landmark : "") +
          '" ' +
          (existing ? "disabled" : "") +
          '></label><label>Observed in Bengaluru · IST<input id="observed" type="datetime-local" min="2018-01-01T00:00" value="' +
          (r?.observed || data.now) +
          '" required ' +
          (existing ? "disabled" : "") +
          "></label>" +
          '<div class="grid"><label>Observation<select id="condition" required><option value="">Choose condition</option><option>Seepage</option><option>Steady leak</option><option>Heavy leak</option><option>Burst</option></select></label><label>Measured loss · m³/h<input type="number" min="0.001" step="any" id="rate" value="' +
          (r?.rate ?? "") +
          '" placeholder="Optional"></label></div>') +
      (existing
        ? '<label>Status<select id="status"><option>Open</option><option>Inspecting</option><option>Closed</option></select></label>'
        : "") +
      '<label>Assigned crew<input id="crew" maxlength="64" placeholder="Optional team or initials" value="' +
      esc(r?.crew) +
      '"></label><label>Inspection notes<textarea rows="2" maxlength="800" placeholder="Add findings before closing" id="notes">' +
      esc(r?.notes) +
      '</textarea></label><button class="wide primary">' +
      (existing
        ? "Save changes"
        : plan
          ? "Add inspection to queue"
          : "Save and rank pipe") +
      "</button></form>",
  );
  if (existing) $("status").value = r.status;
  if (!plan) {
    $("condition").value = r?.condition || "";
    function ref() {
      const id = $("line").value.trim().toUpperCase(),
        l = lines[id];
      if (!l) {
        $("refPoint").textContent =
          "Tip · Select a line on the map to mark a specific point.";
        return;
      }
      site = (id === chosenLine && (loc?.site || r?.site)) || l.mid;
      $("refPoint").textContent =
        l.area +
        " · " +
        (l.street || l.name) +
        " · " +
        point(site) +
        (site === l.mid ? " (line midpoint)" : " (selected point)");
    }
    $("line").oninput = ref;
    ref();
  }
  $("entry").onsubmit = async (e) => {
    e.preventDefault();
    let body = { crew: $("crew").value, notes: $("notes").value };
    if (!plan) {
      body.condition = $("condition").value;
      body.rate = $("rate").value ? Number($("rate").value) : null;
      if (!existing)
        Object.assign(body, {
          line: $("line").value.trim().toUpperCase(),
          observed: $("observed").value,
          site,
          landmark: $("land").value,
        });
    } else if (!existing) body.origin = plan;
    if (existing) body.status = $("status").value;
    const submit = e.target.querySelector("button");
    submit.disabled = true;
    try {
      let saved = await api(
        "/api/city/jobs" + (existing ? "/" + existing : ""),
        body,
        existing ? "PATCH" : "POST",
      );
      closeBox();
      group = body.status === "Closed" ? "Closed" : "Active";
      severity = "";
      search = "";
      await refresh();
      if (page === "reports") {
        location.assign(url("/priorities", { tab: group }));
        return;
      }
      toast((existing ? "Updated" : "Saved") + " · Work order #" + saved.id);
      if (page === "map") {
        const v = data.rows.find((x) => x.id === saved.id);
        if (v && isActive(v)) focusRow(v);
        else fit();
      }
    } finally {
      submit.disabled = false;
    }
  };
}
// Project the offline roads and ward outlines once. Labels are placed only where space permits.
function background() {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "pointer-events:none;position:absolute;z-index:220";
  map.getPanes().tilePane.appendChild(canvas);
  const project = (p) => map.project(p, 0);
  const bounds = (points) => ({
    pts: points.map(project),
    bounds: L.latLngBounds(points),
  });
  const polygons = wards.map(([n, p, pts]) => ({
    ...bounds(pts),
    name: n,
    at: project(p),
  }));
  const vectors = roads.ways.map(([k, a, name]) => {
    let pts = [];
    for (let i = 0; i < a.length; i += 2)
      pts.push([a[i] / 1e5, a[i + 1] / 1e5]);
    return { ...bounds(pts), name, kind: k % 10 };
  });
  const prominent = [
    "Malleswaram",
    "Ulsoor",
    "Basavanagudi",
    "Koramangala",
    "Yelahanka Satellite Town",
    "Rajaji Nagar",
    "Jayanagar",
    "Whitefield",
    "BTM Layout",
    "Kengeri",
    "Hennur",
    "HSR - Singasandra",
    "Banashankari Temple ward",
    "Marathahalli",
    "Peenya",
    "Bellanduru",
    "Vijayanagar",
    "Hebbala",
    "Domlur",
    "Gandhinagar",
    "Jakkuru",
    "Kumaraswamy Layout",
    "Thanisandra",
    "J P Nagar",
    "Bommanahalli",
    "Agara",
    "Mathikere",
    "Shanthi Nagar",
    "Lingarajapura",
    "Chamrajapet",
  ];
  const primary = prominent
    .map((n) => polygons.find((w) => w.name === n))
    .filter(Boolean);
  const zoomed = () => (canvas.style.visibility = "hidden");
  map.on("zoomstart", zoomed);
  function render() {
    const theme = getComputedStyle(document.documentElement),
      v = (k) => theme.getPropertyValue("--" + k).trim();
    let size = map.getSize(),
      w = size.x,
      h = size.y,
      dpr = Math.min(2, devicePixelRatio || 1);
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
    canvas.style.visibility = "";
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    if ($("tiles").checked) return;
    const ctx = canvas.getContext("2d"),
      z = map.getZoom(),
      b = map.getBounds(),
      m = 2 ** z,
      off = map.project(b.getNorthWest(), z);
    ctx.scale(dpr, dpr);
    const x = (p) => p.x * m - off.x,
      y = (p) => p.y * m - off.y;
    function trace(a) {
      let p = a.pts;
      ctx.moveTo(x(p[0]), y(p[0]));
      for (let i = 1; i < p.length; i++) ctx.lineTo(x(p[i]), y(p[i]));
    }
    let shown = polygons.filter((a) => a.bounds.intersects(b));
    ctx.fillStyle = v("ward");
    ctx.strokeStyle = v("edge");
    ctx.lineWidth = 0.6;
    ctx.setLineDash([3, 3]);
    for (let a of shown) {
      ctx.beginPath();
      trace(a);
      ctx.fill();
      if ($("wards").checked) ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const available = vectors.filter((a) => a.bounds.intersects(b));
    if ($("roads").checked) {
      for (let k = 4; k >= 0; k--) {
        let width =
          [3.3, 3.1, 2.4, 1.5, 0.78][k] *
          Math.min(4, Math.max(0.75, 2 ** ((z - 12) * 0.5)));
        ctx.beginPath();
        for (let s of available) if (s.kind === k) trace(s);
        ctx.strokeStyle = v("street");
        ctx.lineWidth = width + 1;
        ctx.stroke();
        ctx.strokeStyle = v("halo");
        ctx.lineWidth = width;
        ctx.globalAlpha = 0.85;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    if (!$("labels").checked) return;
    const occupied = queue().map((r) => {
      let p = project(r.site);
      return [x(p), y(p), 14];
    });
    function label(p, name, font, dist) {
      let px = x(p),
        py = y(p);
      ctx.font = font + " DM";
      ctx.textAlign = "center";
      ctx.lineJoin = "round";
      const width = ctx.measureText(name).width / 2;
      if (
        px < width + 3 ||
        py < 13 ||
        py > h - 15 ||
        px > w - width - 3 ||
        occupied.some(
          ([a, b, l]) =>
            Math.abs(a - px) < l + width + dist && Math.abs(b - py) < dist + 16,
        )
      )
        return;
      ctx.strokeStyle = v("halo");
      ctx.lineWidth = 4;
      ctx.strokeText(name, px, py);
      ctx.fillStyle = v("label");
      ctx.fillText(name, px, py);
      occupied.push([px, py, width]);
    }
    if (z < 13) label(project([12.9716, 77.5946]), "BENGALURU", "700 15px", 18);
    for (let a of primary) label(a.at, a.name, "700 12px", 14);
    if (z >= 12) for (let a of shown) label(a.at, a.name, "700 11px", 10);
    if (z >= 13 && $("roads").checked) {
      let names = new Set();
      for (let a of available)
        if (a.name && !names.has(a.name)) {
          let n = occupied.length;
          label(a.pts[Math.floor(a.pts.length / 2)], a.name, "11px", 22);
          if (n !== occupied.length) names.add(a.name);
        }
    }
  }
  map.on("moveend resize zoomend", render);
  return render;
}
function mapInit() {
  map = L.map("map", {
    zoomSnap: 0.25,
    zoomDelta: 0.75,
    zoomControl: false,
    minZoom: 10,
    maxZoom: 18,
    maxBounds: [
      [12.6, 77.12],
      [13.38, 78.08],
    ],
    preferCanvas: true,
    attributionControl: true,
    zoomAnimation: false,
  }).setView([12.979, 77.596], 11.5);
  map.attributionControl
    .setPrefix(false)
    .addAttribution(
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · DataMeet · OpenBangalore',
    );
  L.control.zoom({ position: "topright" }).addTo(map);
  L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);
  const draw = background();
  map.drawBackground = draw;
  let tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
  });
  tiles.on("tileerror", () => {
    if (!$("tiles").checked) return;
    $("tiles").checked = false;
    tiles.remove();
    draw();
    toast("Street tiles unavailable. Using the offline city map.");
  });
  $("tiles").onchange = () => {
    if ($("tiles").checked) tiles.addTo(map);
    else tiles.remove();
    draw();
  };
  for (let key of ["labels", "roads", "wards"]) $(key).onchange = draw;
  basemap = L.layerGroup().addTo(map);
  markers = L.layerGroup().addTo(map);
  overlay = L.layerGroup().addTo(map);
  $("layers").onclick = () => ($("options").hidden = !$("options").hidden);
  $("lines").onchange = paint;
  $("areas").onchange = paint;
  $("fit").onclick = fit;
  $("expand").onclick = () => {
    $("mapcard").classList.toggle("full");
    map.invalidateSize();
  };
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("dialog").open) {
      $("mapcard").classList.remove("full");
      $("options").hidden = true;
      map.invalidateSize();
    }
  });
  new ResizeObserver(() => map.invalidateSize()).observe($("map"));
  map.on("click", () => {
    $("options").hidden = true;
  });
  Object.entries(lines).forEach(([id, l]) => {
    let line = L.polyline(l.coords, {
      color: "#0a9396",
      weight: 3,
      opacity: 0.8,
    }).addTo(basemap);
    line.key = id;
    line.on("click", (e) => {
      let best = Infinity,
        site;
      const p = map.latLngToLayerPoint(e.latlng);
      for (let i = 1; i < l.coords.length; i++) {
        let a = map.latLngToLayerPoint(l.coords[i - 1]),
          b = map.latLngToLayerPoint(l.coords[i]),
          q = L.LineUtil.closestPointOnSegment(p, a, b),
          len = a.distanceTo(b),
          t = len ? a.distanceTo(q) / len : 0;
        if (p.distanceTo(q) < best) {
          best = p.distanceTo(q);
          site = l.coords[i].map(
            (x, j) => l.coords[i - 1][j] * (1 - t) + x * t,
          );
        }
      }
      showLine(id, site, false);
    });
  });
  $("names").innerHTML =
    Object.entries(lines)
      .map(
        ([k, l]) =>
          '<option value="' +
          k +
          '">' +
          esc(l.area) +
          " · " +
          esc(l.street) +
          "</option>",
      )
      .join("") +
    wards.map(([n]) => '<option value="' + esc(n) + '"></option>').join("");
  $("find").onsubmit = (e) => {
    e.preventDefault();
    let q = $("query").value.trim().toLowerCase();
    if (!q) return;
    let id = q.toUpperCase();
    if (/^\d{1,3}$/.test(q)) id = "BLR-" + q.padStart(3, "0");
    if (lines[id]) {
      showLine(id, lines[id].mid, true);
      return;
    }
    let w = wards.find(([n]) => n.toLowerCase() === q);
    if (w) {
      map.setView(w[1], 14);
      return;
    }
    let matches = Object.entries(lines)
      .filter(([k, v]) =>
        [v.name, v.area, v.street].join(" ").toLowerCase().includes(q),
      )
      .slice(0, 20);
    let street = roads.ways.find((w) => w[2]?.toLowerCase().includes(q));
    if (!matches.length && !street)
      return toast("No matching line, ward or main road. Try a shorter name.");
    box(
      "Search results",
      (street
        ? '<button id="street" class="result">' +
          esc(street[2]) +
          "<small>Locate this road</small></button>"
        : "") +
        matches
          .map(([k, v]) =>
            btn(
              "line:" + k,
              k + " · " + esc(v.area) + "<small>" + esc(v.name) + "</small>",
              "result",
            ),
          )
          .join(""),
    );
    if (street)
      $("street").onclick = () => {
        closeBox();
        map.setView([street[1][0] / 1e5, street[1][1] / 1e5], 15);
      };
  };
  fit();
  draw();
}
function fit() {
  map.closePopup();
  selected = null;
  focusCase = null;
  const mobile = map.getSize().x < 560;
  map.fitBounds(
    mobile
      ? [
          [12.87, 77.48],
          [13.11, 77.71],
        ]
      : [
          [12.868, 77.49],
          [13.076, 77.7],
        ],
    { padding: [15, 22], animate: false },
  );
  paint();
}
function paint() {
  if (!map) return;
  map.drawBackground?.();
  const q = queue(),
    top = q[0],
    key = selected || top?.line;
  let dark = document.documentElement.dataset.theme === "dark";
  const selectedColor =
    q.find((r) => r.line === key)?.level === "Emergency"
      ? "#d6384a"
      : dark
        ? "#ff9d5b"
        : "#d15c16";
  basemap.eachLayer((l) => {
    const focus = l.key === key,
      weight = focus ? 5 : map.getZoom() < 12 ? 2 : 3;
    l.setStyle({
      color: focus ? selectedColor : dark ? "#30b7bf" : "#138e9b",
      weight,
      opacity: focus ? 1 : 0.73,
    });
    if (focus) l.bringToFront();
  });
  if ($("lines").checked && !map.hasLayer(basemap)) basemap.addTo(map);
  if (!$("lines").checked) basemap.remove();
  markers.clearLayers();
  overlay.clearLayers();
  if (focusCase?.origin) {
    const r = focusCase;
    L.polyline([r.site, r.centre], {
      color: "#7950b0",
      weight: 2,
      dashArray: "5 6",
    }).addTo(overlay);
    L.circle(r.centre, {
      radius: 250,
      color: "#8755ca",
      weight: 1.5,
      fillOpacity: 0.15,
    })
      .bindPopup(esc(r.area) + " · Approximate reference")
      .addTo(overlay);
  }
  const groupBy = new Set();
  q.forEach((r, i) => {
    const pos = r.site.join(",");
    if (groupBy.has(pos)) return;
    groupBy.add(pos);
    let n = i ? 25 : 33,
      fill = {
        Emergency: "#ca223b",
        High: "#c44b11",
        Medium: "#99630c",
        Low: "#30689c",
      }[r.level];
    L.marker(r.site, {
      title: r.line + " · " + r.location,
      icon: L.divIcon({
        className: "numberPin",
        html:
          '<span class="mapnum ' +
          (!i ? "first" : "") +
          '" style="--marker:' +
          fill +
          '">' +
          (i + 1) +
          "</span>",
        iconSize: [n, n],
      }),
      zIndexOffset: i === 0 ? 800 : 100,
    })
      .on("click", () => focusRow(r))
      .addTo(markers);
  });
  if ($("areas").checked)
    for (let a of data.articles.filter(period))
      if (a.centre)
        L.circle(a.centre, {
          radius: 430,
          color: "#865cc4",
          weight: 1,
          fillOpacity: 0.13,
        })
          .bindPopup(esc(a.area) + " · Area reference only")
          .addTo(overlay);
}
function showLine(id, p, move) {
  closeBox();
  selected = id;
  focusCase = null;
  chosen = { line: id, site: p };
  $("lines").checked = true;
  paint();
  if (move) map.setView(p, 15);
  let v = lines[id],
    r = queue().find((x) => x.line === id);
  L.popup({ maxWidth: 280 })
    .setLatLng(p)
    .setContent(
      "<b>" +
        id +
        " · " +
        esc(v.area) +
        "</b><p>" +
        esc(v.name) +
        "</p><small>" +
        v.length +
        " m · " +
        point(p) +
        "<br>Point on 2014 geometry</small><div>" +
        btn("new", "Report here", "primary") +
        (r ? btn("detail:" + index(r), "Review") : "") +
        "</div>",
    )
    .openOn(map);
}
function focusRow(r) {
  if (page !== "map") {
    location.assign(visit(r));
    return;
  }
  closeBox();
  focusCase = r;
  selected = r.line;
  chosen = { line: r.line, site: r.site };
  $("lines").checked = true;
  paint();
  map.setView(r.site, r.origin ? 14 : 15);
  $("mapcard").scrollIntoView({ block: "nearest" });
  L.popup({ maxWidth: 275, offset: [0, -11] })
    .setLatLng(r.site)
    .setContent(
      "<b>" +
        r.line +
        " · " +
        esc(r.location) +
        "</b><p>" +
        esc(
          r.origin
            ? "Preventive check only. Purple marks the reported area."
            : r.condition + " · Field report",
        ) +
        "</p>" +
        badge(r) +
        " <b>" +
        r.score +
        "/100</b><div>" +
        btn("detail:" + index(r), "Review", "primary") +
        btn("new", "Report here") +
        "</div>",
    )
    .openOn(map);
}
function about() {
  box(
    "Data & scoring",
    '<h3>Where the pipes come from</h3><p>378 line traces from <a href="https://github.com/openbangalore/bwssb/blob/master/scraped/CWSS_water_pipes_kml.kml" target="_blank">OpenBangalore’s 2014 BWSSB archive</a>. BLR numbers are app references in source order. Confirm routes locally. The map does not include later extensions.</p><p>Roads © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, ODbL. Boundaries use <a href="https://github.com/datameet/Municipal_Spatial_Data/tree/master/Bangalore">DataMeet’s 2022 ward layer</a> for orientation. Labels and candidate points are approximate.</p><h3>Preventive checks</h3><p>For selected public reports, the nearest line within 1.5 km of a ward or road reference gives a starting point. The score uses reported impact (40), recency as of 16 Dec 2026 (25), follow-up status (20) and proximity (15). High starts at 75 and medium at 50. A high score does not establish a current leak. The area markers use a representative point within the ward or the midpoint of the longest matching road segment.</p><h3>Active field reports</h3><p>All active observations outrank preventive checks. A measured rate of 6, 12 or 20 m³/h raises the minimum to medium, high or emergency. A burst triggers an emergency even without a rate. The strongest indicator determines the 25-point band. Rate and time add up to 16 and 8 points within it.</p><p>The Sensor AI page uses a separate simulated L-Town dataset. Bengaluru has no connected live sensors in this installation.</p>',
  );
}
document.addEventListener("click", (e) => {
  let act = e.target.closest("[data-act]")?.dataset.act;
  if (!act) return;
  const [k, v] = act.split(":"),
    r = by(Number(v));
  if (k === "line") showLine(v, lines[v].mid, true);
  if (k === "group") {
    group = v;
    board();
  }
  if (k === "focus") focusRow(r);
  if (k === "detail") details(r);
  if (k === "manage") editor(r);
  if (k === "new") editor(null, chosen);
  if (k === "log") editor(null, { line: r.line, site: r.site });
});
function render() {
  $("export").href = "/api/city/export.csv?year=" + $("year").value;
  alarm();
  if (page === "map") {
    sidebar();
    paint();
  } else if (page === "priorities") board();
  else news();
}
async function refresh() {
  data = await api("/api/city");
  render();
}
async function start() {
  document.querySelector("[data-page=" + page + "]").classList.add("active");
  $("layout").hidden = page !== "map";
  $("board").hidden = page !== "priorities";
  $("stories").hidden = page !== "reports";
  $("export").hidden = page === "reports";
  $("title").textContent = {
    map: "Water distribution",
    priorities: "Inspection priorities",
    reports: "Public reports",
  }[page];
  $("year").innerHTML =
    Array.from(
      { length: 9 },
      (_, i) =>
        '<option value="' +
        (2026 - i) +
        '">Reports · ' +
        (2026 - i) +
        "</option>",
    ).join("") + '<option value="all">All years</option>';
  $("year").value = /^(201[89]|202[0-6]|all)$/.test(params.get("year"))
    ? params.get("year")
    : "2026";
  $("year").onchange = () => {
    history.replaceState({}, "", url(demoRoute));
    if (map) fit();
    render();
    updateNav();
  };
  function updateNav() {
    for (let a of document.querySelectorAll("[data-page]"))
      a.href = url(a.pathname);
  }
  updateNav();
  [data, lines] = await Promise.all([
    api("/api/city"),
    api("/static/city/lines.json"),
  ]);
  $("create").onclick = async () => {
    data = await api("/api/city");
    editor(null, null);
  };
  $("sources").onclick = $("about").onclick = about;
  if (page === "map") {
    [wards, roads] = await Promise.all([
      api("/static/city/districts.json"),
      api("/static/city/roads.json"),
    ]);
    mapInit();
    map.on("zoomend", paint);
    let target = data.rows.find(
      (r) =>
        (r.origin && r.origin === Number(params.get("ref"))) ||
        (r.id && r.id === Number(params.get("task"))),
    );
    if (target) focusRow(target);
    let area = data.articles[Number(params.get("area")) - 1];
    if (area?.centre) {
      $("areas").checked = true;
      map.setView(area.centre, 13);
      L.popup()
        .setLatLng(area.centre)
        .setContent(esc(area.area) + " · Approximate area only")
        .openOn(map);
    }
  }
  render();
  setInterval(async () => {
    if ($("dialog").open || document.activeElement?.matches("input,select"))
      return;
    try {
      const latest = await api("/api/city");
      if (JSON.stringify(latest.rows) !== JSON.stringify(data.rows)) {
        data = latest;
        render();
      }
    } catch {
      toast("Local server disconnected. Readings may be stale.");
    }
  }, 6000);
}
start().catch((e) => {
  toast(e.message);
  console.error(e);
});
