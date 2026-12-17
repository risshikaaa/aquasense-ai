const $ = id => document.getElementById(id);
const fmt = value => value == null ? "—" : value.toLocaleString(undefined,{maximumFractionDigits:2});
const percent = value => value.toLocaleString(undefined,{style:"percent",maximumFractionDigits:1});
const names = {normal:"Normal demand",peak:"Peak demand",library:"Library leak",residence:"Residence leak",clinic:"Clinic leak",multiple:"Three leaks",offline:"Missing reading"};
const state = r => !r.available ? "gap" : r.alert ? "alarm" : "ok";
const section = r => "B–" + r.id[1];
let data, selected, pending;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

function reveal(element, delay = 0) {
  if (reducedMotion.matches) return;
  element.animate(
    [{ opacity: .45, transform: "translateY(5px)" }, { opacity: 1, transform: "translateY(0)" }],
    { duration: 300, delay, easing: "ease-out" }
  );
}
function chart(r, column, title, unit) {
  const values = r.readings.map(row=>row[column]);
  const lo = Math.min(...values.filter(Number.isFinite)) - .05;
  const hi = Math.max(...values.filter(Number.isFinite)) + .05;
  const points = values.map((v,i)=>v==null?"":(i*24)+","+(48-42*(v-lo)/(hi-lo))).join(" ");
  const line = r.readings.map(row=>fmt(row[column])).join(", ");
  return `<div class="row metric"><span>${title}</span><b>${fmt(values.at(-1))} ${unit}</b></div>
  <svg class="plot" viewBox="0 0 340 54" preserveAspectRatio="none" role="img" aria-label="${title} in ${unit}, minute 0 to 14: ${line}">
  <rect x="240" width="100" height="54" fill="currentColor" opacity=".08"/>
  <path d="M0 27H340M240 0V54" stroke="currentColor" opacity=".42" stroke-dasharray="3 4"/>
  <polyline points="${points}" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linejoin="round"/></svg>`;
}
function inspect(id) {
  selected = id;
  const r = data.rows.find(row=>row.id===id);
  for(const b of $("branches").children) b.setAttribute("aria-pressed",String(b.dataset.id===id));
  const [inlet,outlet,up,down] = r.readings.at(-1);
  const reason = !r.available ? "Outlet reading missing. Check the meter before estimating loss." :
    r.alert ? `Possible leak. Pressure fell ${fmt(r.pressure)} bar more than expected on average over 3 minutes.` :
    data.scenario==="peak" ? "Both flows rose together. Pressure stayed within the expected range for higher demand." :
    "No sustained anomaly. Inlet and outlet flows are close.";
  $("detail").className = "panel "+state(r);
  $("detail").innerHTML = `<div class="row"><h2>${r.name}</h2><b>Section ${section(r)}</b></div>
    <p class="reason">${reason}</p>
    ${chart(r,0,"Inlet flow","L/min")}${chart(r,3,"Outlet pressure","bar")}
    <div class="row time"><span>0 min</span><span>10 min</span><span>14 min</span></div>
    <div class="row bottom"><span>Outlet flow <b>${fmt(outlet)} L/min</b></span><span>Inlet pressure <b>${fmt(up)} bar</b></span></div>`;
  $("detail").querySelectorAll(".plot").forEach((plot, index) => reveal(plot, index * 45));
}
function render(){
  const alerts = data.rows.filter(r=>r.alert).sort((a,b)=>b.score-a.score);
  const gap = data.rows.some(r=>!r.available);
  const loss = alerts.reduce((sum,r)=>sum+r.rate,0);
  const summary = [
    ["Network status",gap?"Incomplete":alerts.length?"Inspect":"Normal",""],
    ["Suspected leaks",alerts.length,""],
    ["Estimated loss",gap?"—":fmt(loss),"L/h"],
    ["Potential savings",gap?"—":fmt(loss*24),"L/day"]
  ];
  $("summary").innerHTML = summary.map(([label,value,unit],i)=>`<div class="${i?"":gap?"gap":alerts.length?"alarm":"ok"}">${label}<strong>${value} <small>${unit}</small></strong></div>`).join("");
  $("mode").textContent = names[data.scenario];
  data.rows.forEach((r,i)=>{
    $("pipe"+r.id).setAttribute("class",state(r));
    if (r.alert && !reducedMotion.matches) {
      $("pipe"+r.id).animate([{ opacity: .25 }, { opacity: 1 }], {
        duration: 450, easing: "ease-out"
      });
    }
    let button = $(r.id);
    if (!button) {
      button = document.createElement("button");
      button.id = button.dataset.id = r.id;
      button.style.top = (i+.5)*100/3+"%";
      button.onclick = ()=>inspect(r.id);
      $("branches").append(button);
    }
    button.className = state(r);
    button.innerHTML = `<b>${section(r)} &nbsp; ${r.name}</b><span>${!r.available?"Data gap":r.alert?fmt(r.rate)+" L/h est. loss":fmt(r.readings.at(-1)[0])+" L/min in"}</span>`;
  });
  $("list").innerHTML = alerts.map((r,index)=>`<button class="item" data-id="${r.id}">
    <strong>${index+1}</strong><b>${section(r)} &nbsp; ${r.name}</b>
    <span>${fmt(r.rate)} L/h est.</span><span>${r.volume} loss + ${r.severity} pressure + ${r.impact} service</span>
    <b>${r.score}/100 &nbsp; ${r.score>=70?"High":r.score>=40?"Medium":"Low"}</b></button>`).join("") ||
    `<p>${gap?"Check the B–D outlet meter. Loss is unknown until readings resume.":"No sections flagged. Run a leak scenario to see the ranked inspection list."}</p>`;
  inspect(alerts[0]?.id || "BD");
  $("summary").querySelectorAll("strong").forEach((value, index) => reveal(value, index * 35));
  $("list").querySelectorAll(".item").forEach((item, index) => reveal(item, index * 55));
}
$("list").onclick = e=>{
  const button = e.target.closest("button");
  if(button){inspect(button.dataset.id);$(selected).focus();$("detail").scrollIntoView({block:"nearest"});}
};
async function run(scenario){
  pending?.abort();
  const request = new AbortController();
  pending = request;
  $("error").hidden = true;
  const runButton = $("controls").querySelector(".primary");
  runButton.disabled = true;
  runButton.textContent = "Running…";
  try{
    const res = await fetch("/api/simulation?scenario="+encodeURIComponent(scenario),{signal:request.signal});
    if(!res.ok) throw Error();
    data = await res.json();
    render();
    history.replaceState(null,"",scenario==="normal"?"/aquasense-ai/":"/aquasense-ai/?scenario="+scenario);
  } catch(e) {
    if(e.name==="AbortError") return;
    $("error").textContent="Simulation unavailable. Check the local server and retry.";
    $("error").hidden=false;
    console.error(e);
  } finally {
    if (pending === request) {
      runButton.disabled = false;
      runButton.textContent = "Run scenario";
    }
  }
}
$("controls").onsubmit=e=>{e.preventDefault();run($("scenario").value);};
$("reset").onclick=()=>{$("scenario").value="residence";run("normal");};
function show(title,html){
  $("title").textContent=title;
  $("notes").innerHTML=html;
  document.querySelector("dialog").showModal();
}
$("method").onclick=()=>show("Inspection scoring",`<p>A random forest looks for excess inlet flow and pressure drop beyond the expected 0.003 bar per L/min of outlet demand. Three consecutive positive readings flag the branch between the two meters. The precise fault location is unknown.</p>
<p>The last 3 readings give the mean inlet minus outlet flow, multiplied by 60 for L/h. This assumes no storage or unmetered use. Only flagged branches contribute to estimates.</p>
<ul><li>Loss earns 1 point per 24 L/h, up to 50.</li><li>Excess pressure drop earns 30 points per bar, up to 30.</li><li>Service importance adds 8 for the library, 14 for the residence or 20 for the clinic.</li></ul>
<p>We round each component. High starts at 70 and medium at 40. These weights are illustrative. Inspect the highest score first.</p>`);
$("model").onclick=()=>{
  if(!data) return show("Model results","Waiting for simulated data. Check your local server if this continues.");
  const m=data.metrics;
  show("Model results",`<p>We trained a random forest on 1,800 synthetic five-minute events. We tested it on ${fmt(m.events)} new events generated with a separate seed and 20% more meter noise.</p>
  <p><b>Precision ${percent(m.precision)} &nbsp; Recall ${percent(m.recall)} &nbsp; F1 ${percent(m.f1)}</b></p>
  <p>False alerts occurred in ${m.false} of ${m.healthy} normal events, including ${m.peakFalse} of ${m.peak} peak-demand events. Mean delay among detected events was ${fmt(m.delay)} minutes from the first affected reading.</p>
  <p>An event counts as detected if any 3 consecutive minutes trigger an alert. Small leaks can be missed. Training and test events share one simulator. These results do not measure real-world performance.</p>`);
};
const initial = new URLSearchParams(location.search).get("scenario");
if(Object.hasOwn(names, initial) && initial!=="normal") $("scenario").value=initial;
run(Object.hasOwn(names,initial)?initial:"normal");
