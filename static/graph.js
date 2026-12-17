// All geometry is projected from EPANET coordinates. Pan and zoom never change connectivity.
const $ = (id) => document.getElementById(id);
const scheme = {
  info: "M12 9V8m0 8v-5M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20",
  x: "M6 6l12 12M6 18L18 6",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  calendar: "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2",
  down: "M6 9l6 6 6-6",
  play: "M7 4v16l12-8z",
  pause: "M8 5v14M16 5v14",
  alarm:
    "M5 16v-4a7 7 0 1 1 14 0v4l2 2v1H3v-1zM10 22h4M12 3V2M3 4l-1 2m19-2 1 2",
  mute: "M3 3l18 18M5 8v7l-2 3h13m3-5v-3a7 7 0 0 0-10-6m1 17h4",
  flag: "M12 3L2 20h20L12 3zM12 9v4m0 3v.5",
  pin: "M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  tick: "M4 12l5 5L20 6",
  replay: "M4 9a9 9 0 1 1 0 7 M4 3v6h6 M12 8v5l3 2",
  check: "M20 12a8 8 0 1 1-4-7m-8 6 4 4L22 4",

  map: "M4 18L9 6l10 12M9 6l10 1v11M4 18h15 M2 16h4v4H2zM7 4h4v4H7zM17 5h4v4h-4zM17 16h4v4h-4z",
  activity: "M2 12h5l3-9 4 18 3-9h5",
  orders: "M8 5H5v16h14V5h-3 M9 3h6v4H9z M8 12h8M8 16h6",
  db: "M3 6a9 4 0 1 0 18 0a9 4 0 1 0-18 0 M3 6v12a9 4 0 0 0 18 0V6M3 12a9 4 0 0 0 18 0",
  upload: "M12 16V3M7 8l5-5 5 5M4 14v6h16v-6",
  sun: "M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
  moon: "M20.9 14A9 9 0 0 1 10 3.1 9 9 0 1 0 20.9 14Z",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  search: "M17 10a7 7 0 1 0-14 0a7 7 0 1 0 14 0M15 15l6 6",
  expand: "M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6",
  fit: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M9 9h6v6H9z",
  flow: "M2 7h16l-4-4m8 14H6l4 4M19 7l-5 5M5 17l5-5",
  gauge: "M3 18a10 10 0 1 1 18 0H3zM12 15l5-6M5 12h2m5-7v2",
  drop: "M12 2C8 8 4.5 11 4.5 15A7.5 7.5 0 1 0 19.5 15C19.5 11 16 8 12 2ZM8 15q0 3 3 3",
  clock: "M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 6v6l4 2",
};
const icon = (id) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  scheme[id] +
  '"/></svg>';
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
let graph,
  reading,
  selected = "",
  camera = { x: 1480, y: 835, zoom: 1 },
  drag;
const map = $("map");
function initMap(g) {
  graph = g;
  const pipes = Object.values(g.links).filter((l) => l.kind === "pipe").length;
  $("graphStats").textContent =
    pipes +
    " pipes  ·  " +
    Object.keys(g.nodes).length +
    " nodes  ·  33 pressure sensors  ·  L-Town schematic";
  $("assets").innerHTML = [...Object.keys(g.links), ...Object.keys(g.nodes)]
    .map((id) => '<option value="' + id + '"></option>')
    .join("");
}
function centerOf(id) {
  const line = graph.links[id];
  if (!line) return graph.nodes[id];
  const a = graph.nodes[line.a],
    b = graph.nodes[line.b];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
function focusAsset(id) {
  const c = centerOf(id);
  if (!c) return;
  camera = { x: c.x, y: c.y, zoom: Math.max(3, camera.zoom) };
  drawGraph();
}
function fit() {
  camera = { x: 1480, y: 835, zoom: 1 };
  drawGraph();
}
function scale() {
  return (
    Math.min((map.clientWidth - 35) / 3000, (map.clientHeight - 55) / 1720) *
    camera.zoom
  );
}
function zoom(z, x = map.clientWidth / 2, y = map.clientHeight / 2) {
  const old = scale();
  camera.zoom = Math.min(22, Math.max(1, camera.zoom * z));
  if (camera.zoom === 1) return fit();
  const delta = 1 / old - 1 / scale();
  camera.x += (x - map.clientWidth / 2) * delta;
  camera.y -= (y - map.clientHeight / 2) * delta;
  drawGraph();
}
function drawGraph() {
  if (!reading || !graph || !map.clientWidth) return;
  const w = map.clientWidth,
    h = map.clientHeight,
    s = scale(),
    small = w < 600;
  const pos = (n) => [
    w / 2 + (n.x - camera.x) * s,
    h / 2 - 7 - (n.y - camera.y) * s,
  ];
  const points = {};
  for (const [id, n] of Object.entries(graph.nodes)) points[id] = pos(n);
  const { links, nodes } = graph,
    ai = reading.mode === "ai",
    alert = ai ? "var(--amber)" : "var(--critical)";
  const highlighted = new Set(reading.items.flatMap((r) => r.pipes));
  const colors = Object.fromEntries(
    reading.items.map((it) => [it.asset, tone(it.level)]),
  );
  const chosen = links[selected],
    touching = new Set(nodes[selected]?.links || []);
  let base = "",
    hit = "",
    bright = "",
    labels = "",
    markers = "",
    names = "",
    pins = "",
    dots = "";
  const coords = (x, y) => ' cx="' + x + '" cy="' + y + '"';
  const seen = new Set(),
    occupied = [];
  for (const [id, edge] of Object.entries(links)) {
    const [x, y] = points[edge.a],
      [X, Y] = points[edge.b];
    if (
      Math.max(x, X) < -15 ||
      Math.min(x, X) > w + 15 ||
      Math.max(y, Y) < -15 ||
      Math.min(y, Y) > h + 15
    )
      continue;
    const d = "M" + x + " " + y + "L" + X + " " + Y;
    if (reading.path?.branches.includes(id))
      bright +=
        '<path d="' +
        d +
        '" stroke="var(--amber)" stroke-width="3.5" stroke-dasharray="4 3"/>';
    const active = highlighted.has(id),
      sel = id === selected,
      near = touching.has(id);
    const width =
      (small ? 0.78 : 1) *
      Math.min(3.6, 0.68 + (edge.diameter || 120) / 146) *
      Math.min(1.65, Math.sqrt(camera.zoom));
    base += '<path d="' + d + '" stroke-width="' + width + '"/>';
    if (active || sel || near)
      bright +=
        '<path d="' +
        d +
        '" stroke="' +
        (active
          ? ai
            ? sel
              ? "var(--critical)"
              : alert
            : colors[id]
          : "var(--blue)") +
        '" stroke-width="' +
        (sel ? 6 : active ? 4 : 3) +
        '"/>';
    hit += '<path data-asset="' + id + '" d="' + d + '"/>';
    if ($("ids").checked || camera.zoom >= 6) {
      const mx = (x + X) / 2,
        my = (y + Y) / 2,
        k = Math.floor(mx / 45) + "/" + Math.floor(my / 21);
      if (!seen.has(k) && !active) {
        names += '<text x="' + mx + '" y="' + (my - 4) + '">' + id + "</text>";
        seen.add(k);
      }
    }
    if (edge.kind !== "pipe") {
      const x1 = (x + X) / 2,
        y1 = (y + Y) / 2;
      markers +=
        '<rect data-asset="' +
        id +
        '" x="' +
        (x1 - 4) +
        '" y="' +
        (y1 - 4) +
        '" width="8" height="8" transform="rotate(45 ' +
        x1 +
        " " +
        y1 +
        ')" fill="var(--blue)" stroke="var(--card)"/>';
    }
  }
  for (const [id, n] of Object.entries(nodes)) {
    const [x, y] = points[id];
    if (x < 0 || y < 0 || x > w || y > h) continue;
    const supply = n.kind !== "junction",
      sensor = n.sensor && $("sensors").checked;
    const end = chosen && (id === chosen.a || id === chosen.b);
    const key =
      selected === id ||
      reading.anchor === id ||
      reading.path?.a === id ||
      reading.path?.b === id;
    if (sensor || supply || key || end) {
      const r = key ? 7 : supply ? 6 : small ? 3.0 : 4.5;
      const shape = supply
        ? '<rect x="' +
          (x - r) +
          '" y="' +
          (y - r) +
          '" rx="2" width="' +
          2 * r +
          '" height="' +
          2 * r +
          '"'
        : "<circle " + coords(x, y) + ' r="' + r + '"';
      markers +=
        shape +
        ' data-asset="' +
        id +
        '" fill="' +
        (key && ai ? alert : supply || key ? "var(--blue)" : "var(--mark)") +
        '" stroke="var(--card)" stroke-width="1.6"/>';
      if (supply || key || end || camera.zoom >= 4)
        names += '<text x="' + x + '" y="' + (y - 11) + '">' + id + "</text>";
    } else if (camera.zoom >= 2.1) {
      dots +=
        '<circle data-asset="' +
        id +
        '" ' +
        coords(x, y) +
        ' r="2.6" fill="var(--pipe)"/>';
    }
  }
  function pin(id, color) {
    const [x, y] = pos(centerOf(id));
    if (x < 0 || x > w || y < 0 || y > h) return;
    const bw = small ? 40 : 54,
      bh = small ? 19 : 25;
    let tx, ty;
    for (const [dx, dy] of [
      [0, -28],
      [32, 18],
      [-36, -22],
      [0, 32],
      [48, -24],
      [0, -57],
    ]) {
      tx = Math.max(bw / 2 + 2, Math.min(w - bw / 2 - 3, x + dx));
      ty = Math.min(h - bh / 2 - 5, Math.max(bh / 2 + 5, y + dy));
      if (
        !occupied.some(
          ([a, b]) => Math.abs(a - tx) < bw + 3 && Math.abs(b - ty) < bh + 3,
        )
      )
        break;
    }
    occupied.push([tx, ty]);
    pins +=
      '<g data-asset="' +
      id +
      '"><path d="M' +
      x +
      " " +
      y +
      "L" +
      tx +
      " " +
      ty +
      '" stroke="' +
      color +
      '" stroke-width="1.5"/>' +
      "<circle " +
      coords(x, y) +
      ' r="' +
      (selected === id ? 18 : 12) +
      '" fill="' +
      color +
      '" opacity=".19"/><circle ' +
      coords(x, y) +
      ' r="5.5" fill="' +
      color +
      '" stroke="var(--card)" stroke-width="2"/>' +
      '<rect x="' +
      (tx - bw / 2) +
      '" y="' +
      (ty - bh / 2) +
      '" width="' +
      bw +
      '" height="' +
      bh +
      '" rx="6" fill="' +
      (selected === id || color === "var(--critical)" ? color : "var(--card)") +
      '" stroke="' +
      color +
      '" stroke-width="1.4"/>' +
      '<text text-anchor="middle" x="' +
      tx +
      '" y="' +
      (ty + 4) +
      '" fill="' +
      (selected === id || color === "var(--critical)"
        ? "var(--onPin)"
        : color) +
      '" font-size="' +
      (small ? 10 : 12) +
      '" font-weight="700">' +
      id +
      "</text></g>";
  }
  if (!ai) for (const id of highlighted) pin(id, colors[id]);
  if (ai && !chosen && reading.candidates?.length)
    pin(reading.candidates[0].asset, alert);
  if (chosen && (ai || !highlighted.has(selected)))
    pin(
      selected,
      highlighted.has(selected)
        ? ai
          ? alert
          : colors[selected]
        : "var(--blue)",
    );
  map.innerHTML =
    '<g fill="none" stroke-linecap="round"><g stroke="var(--pipe)" opacity=".93">' +
    base +
    "</g>" +
    bright +
    '</g><g stroke="transparent" fill="none" stroke-width="10" pointer-events="stroke">' +
    hit +
    "</g>" +
    dots +
    markers +
    '<g text-anchor="middle" font-size="11" font-weight="600" stroke="var(--map)" stroke-width="3.5" paint-order="stroke" fill="var(--text)" pointer-events="none">' +
    names +
    labels +
    "</g>" +
    pins;
}
map.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    zoom(e.deltaY < 0 ? 1.25 : 0.8, e.offsetX, e.offsetY);
  },
  { passive: false },
);
map.onpointerdown = (e) => {
  drag = {
    x: e.clientX,
    y: e.clientY,
    start: camera,
    id: e.target.closest("[data-asset]")?.dataset.asset,
    p: e.pointerId,
  };
  map.setPointerCapture(e.pointerId);
};
map.onpointermove = (e) => {
  if (drag) {
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) {
      drag.moved = true;
      map.classList.add("drag");
      $("tip").hidden = true;
      camera = {
        x: Math.max(0, Math.min(2970, drag.start.x - dx / scale())),
        y: Math.max(0, Math.min(1695, drag.start.y + dy / scale())),
        zoom: camera.zoom,
      };
      if (!drag.frame)
        drag.frame = requestAnimationFrame(() => {
          if (drag) drag.frame = null;
          drawGraph();
        });
    }
    return;
  }
  if (!reading) return;
  const id = e.target.closest("[data-asset]")?.dataset.asset;
  const tip = $("tip");
  tip.hidden = !id;
  if (!id) return;
  const edge = graph.links[id];
  tip.textContent =
    id +
    " · " +
    (edge
      ? edge.a +
        " — " +
        edge.b +
        (edge.length ? " · " + edge.length.toFixed(1) + " m" : "")
      : reading.pressure[id]
        ? reading.pressure[id].value + " m head"
        : graph.nodes[id].kind);
  tip.style.left =
    Math.max(
      3,
      Math.min(e.offsetX + 12, map.clientWidth - tip.offsetWidth - 4),
    ) + "px";
  tip.style.top = Math.max(3, e.offsetY - 42) + "px";
};
map.onpointerleave = () => ($("tip").hidden = true);
map.onpointerup = (e) => {
  if (!drag) return;
  if (!drag.moved && drag.id) selectAsset(drag.id);
  drag = null;
  map.classList.remove("drag");
  $("tip").hidden = true;
};
map.onpointercancel = () => {
  drag = null;
  map.classList.remove("drag");
};
$("in").onclick = () => zoom(1.6);
$("out").onclick = () => zoom(0.625);
$("fit").onclick = fit;
$("expand").onclick = () => {
  $("mapPanel").classList.toggle("full");
  drawGraph();
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") $("mapPanel").classList.remove("full");
});
$("sensors").onchange = $("ids").onchange = drawGraph;
$("find").onsubmit = (e) => {
  e.preventDefault();
  const id = [...Object.keys(graph.links), ...Object.keys(graph.nodes)].find(
    (id) => id.toLowerCase() === $("query").value.trim().toLowerCase(),
  );
  if (!id)
    return message("No matching pipe, junction, tank, pump or valve.", true);
  selectAsset(id);
  focusAsset(id);
  $("query").value = "";
};
new ResizeObserver(() => drawGraph()).observe(map);
