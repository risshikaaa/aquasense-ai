const demoRoute = location.pathname.replace(/^\/aquasense-ai/, "").replace(/\/$/, "") || "/";
const originalFetch = window.fetch.bind(window);
const demoData = originalFetch("/aquasense-ai/demo.json").then(response => response.json());
window.fetch = async (path, options = {}) => {
  if (typeof path !== "string") return originalFetch(path, options);
  if (path.startsWith("/static/")) return originalFetch("/aquasense-ai" + path, options);
  if (!path.startsWith("/api/")) return originalFetch(path, options);
  const url = new URL(path, location.origin);
  const params = url.searchParams;
  let key = url.pathname.slice(5);
  if (key === "simulation") key = params.get("scenario") || "normal";
  if (key === "events") key += params.get("mode");
  if (key === "snapshot") key = params.get("mode") + params.get("t");
  const data = await demoData;
  if ((options.method && options.method !== "GET") || !Object.hasOwn(data, key)) {
    return Response.json({error: "This preview includes the opening replay. Run the full project for other dates and saved records."}, {status: 403});
  }
  return Response.json(data[key]);
};
