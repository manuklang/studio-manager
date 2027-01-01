// Einstellungen der Oberfläche aus einer Sicherung prüfen und ergänzen.
const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v) => String(v ?? '').slice(0, 300);
const within = (v, min, max, fallback) => (Number.isInteger(v) && v >= min && v <= max ? v : fallback);
const port = (p) => ({ id: text(p?.id), name: text(p?.name) });

function readRoutes(raw) {
  return (Array.isArray(raw) ? raw : []).filter((r) => r?.from?.name && r?.to?.name).map((r) => ({
    id: text(r.id), on: r.on === true, from: port(r.from), to: port(r.to),
    fromChannel: within(r.fromChannel, 0, 16, 0), toChannel: within(r.toChannel, 0, 16, 0), transpose: within(r.transpose, -127, 127, 0),
    low: within(r.low, 0, 127, 0), high: within(r.high, 0, 127, 127), clock: r.clock !== false, sysex: r.sysex !== false,
  }));
}

/** Übernimmt nur bekannte Felder in der erwarteten Form. */
export function readSettings(raw) {
  const map = (v) => Object.entries(isMap(v) ? v : {});
  return {
    tags: Object.fromEntries(map(raw?.tags).filter(([, list]) => Array.isArray(list) && list.length).map(([key, list]) => [key, list.map(text)])),
    favorites: Object.fromEntries(map(raw?.favorites).filter(([, on]) => on === true)),
    routes: readRoutes(raw?.routes),
    scenes: Object.fromEntries(map(raw?.scenes).map(([name, routes]) => [name, readRoutes(routes)])),
  };
}

/** Ergänzt `current` um alles, was nur in `saved` steht. Vorhandenes bleibt, wie es ist. */
export function mergeSettings(current, saved) {
  const a = readSettings(current);
  const b = readSettings(saved);
  // Gleiche Geräte zweimal verbunden würde jede Note verdoppeln.
  const same = (x, y) => x.id === y.id || (x.from.name === y.from.name && x.to.name === y.to.name);
  return {
    tags: { ...b.tags, ...a.tags }, favorites: { ...b.favorites, ...a.favorites }, scenes: { ...b.scenes, ...a.scenes },
    routes: [...a.routes, ...b.routes.filter((r) => !a.routes.some((o) => same(o, r)))],
  };
}
