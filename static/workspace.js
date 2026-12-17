const guide = document.getElementById("demo-guide");
const route = demoRoute;
const views = [
  { href: "/", label: "Campus simulation", active: route === "/" },
  { href: "/benchmark", label: "L-Town replay", active: route === "/benchmark" },
  { href: "/map", label: "Bengaluru inspections", active: ["/map", "/priorities", "/reports"].includes(route) }
];

const explanations = {
  "/": ["Run Peak demand, then Residence leak. Show how the flow gap and pressure change together.", "/benchmark", "Next: Replay L-Town"],
  "/benchmark": ["Replay onset rewinds the saved test readings. Compare with AI switches from the recorded leak to the model’s estimate and candidate pipes.", "/map", "Next: Open Bengaluru"],
  "/map": ["Purple marks the area mentioned in a public report. A numbered pin suggests a nearby mapped pipe to inspect.", "/priorities", "Open inspection priorities"],
  "/priorities": ["Open the first case and show its score breakdown. The score tells crews where to investigate first.", "/reports", "See the source reports"],
  "/reports": ["Open a source report to see what was reported. Use its map link to see how the app turns the location into an inspection lead.", "/", "Back to campus simulation"]
};

const explanation = explanations[route];
if (guide && explanation) {
  const [description, href, label] = explanation;
  guide.innerHTML = `
    <nav class="demo-nav" aria-label="Demo stages">
      ${views.map(view => `<a href="/aquasense-ai${view.href}" ${view.active ? 'aria-current="step"' : ""}>${view.label}</a>`).join("")}
    </nav>
    <details class="demo-notes">
      <summary>Demo guide</summary>
      <div class="demo-tip"><p>${description}</p><a href="/aquasense-ai${href}">${label}</a></div>
    </details>`;
  guide.hidden = false;
}
