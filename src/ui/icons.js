// Linien-Icons auf einem 20er-Raster, Strichstärke 1,5.
const ring = (x, y, r) => `M${x + r} ${y}a${r} ${r} 0 1 1-${2 * r} 0 ${r} ${r} 0 0 1 ${2 * r} 0`;
const PATHS = {
  plugins: 'M7 2.5V6M13 2.5V6M4.5 6h11v3.5a5.5 5.5 0 0 1-11 0zM10 15v3',
  history: 'M3.2 8a7 7 0 1 1-.1 3.5M3 3.5V8h4.5M10 6.5V10l2.5 1.7',
  projects: 'M2.5 5a1 1 0 0 1 1-1h4l2 2h7a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1zM7.3 11l2 2 3.6-3.8',
  catalog: `${ring(10, 10, 7.5)}M13.2 6.8l-1.9 4.5-4.5 1.9 1.9-4.5z`,
  vault: `${ring(6.8, 13.2, 3.6)}M9.4 10.6l7.1-7.1M13.4 6.6l2.6 2.6`,
  midi: `${ring(10, 10, 7.5)}M5.8 10.5h.01M7.2 13.2h.01M10 14.3h.01M12.8 13.2h.01M14.2 10.5h.01M8.5 3.2v1.6h3V3.2`,
  sysex: 'M5.5 5.5h9v9h-9zM8 2.5v3M12 2.5v3M8 14.5v3M12 14.5v3M2.5 8h3M2.5 12h3M14.5 8h3M14.5 12h3',
  instrument: 'M2.5 4.5h15v11h-15zM7.5 11v4.5M12.5 11v4.5M6.2 4.5V11h2.6V4.5M11.2 4.5V11h2.6V4.5',
  effect: `${ring(10, 10.5, 5)}M10 10.5l2.4-2.4M3.6 15.8l.6-.5M2.4 9.2l.8.1M6 3.6l.4.7M14 3.6l-.4.7M17.6 9.2l-.8.1M16.4 15.8l-.6-.5`,
  refresh: 'M16.5 8A7 7 0 0 0 4 6.2L2.8 7.5M2.8 3.5v4h4M3.5 12A7 7 0 0 0 16 13.8l1.2-1.3M17.2 16.5v-4h-4',
  update: `${ring(10, 10, 7.5)}M10 13.8V6.5M7 9.3l3-3 3 3`,
  export: 'M10 12.5v-9M6.5 7L10 3.5 13.5 7M3.5 12.5v3a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-3',
  import: 'M10 3.5v9M6.5 9l3.5 3.5L13.5 9M3.5 12.5v3a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-3',
  save: 'M5 3.5h10v13.5l-5-3.8L5 17z',
  backup: 'M3 4h14v4H3zM4.5 8v8.500h11V8M8 11.500h4',
  trash: 'M3.5 5.5h13M8 5.5v-2h4v2M5 5.5l.8 11h8.4l.8-11M8.3 8.5v5M11.7 8.5v5',
  power: 'M10 2.5V10M6 5.2a6.5 6.5 0 1 0 8 0',
  folder: 'M2.5 5a1 1 0 0 1 1-1h4l2 2h7a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1z',
  check: 'M3.5 10.5l4.2 4.2L16.5 6',
  link: 'M8.5 11.5l3-3M9.5 5.5l1.7-1.7a3.5 3.5 0 0 1 5 5L14.5 10.5M10.5 14.5l-1.7 1.7a3.5 3.5 0 0 1-5-5L5.5 9.5',
  stop: 'M7 2.5h6L17.5 7v6L13 17.5H7L2.5 13V7zM10 6.5v4.3M10 13.5h.01',
  pause: 'M7 4v12M13 4v12',
  play: 'M6 3.8v12.4L16 10z',
  clear: 'M5 5l10 10M15 5L5 15',
  record: `${ring(10, 10, 7.5)}${ring(10, 10, 3)}`,
  halt: 'M5 5h10v10H5z',
  send: 'M17 3L2.8 8.3l6 2.9 2.9 6zM8.8 11.2L17 3',
  device: 'M2.5 5.5h15v9h-15zM5.5 9h4M5.5 11.5h2M13 10h.01M15 10h.01',
  copy: 'M7 7h9.5v9.5H7zM4.5 13h-1V3.5H13v1',
  eye: `M1.8 10S4.8 4.5 10 4.5 18.2 10 18.2 10 15.2 15.5 10 15.5 1.8 10 1.8 10z${ring(10, 10, 2.3)}`,
  hide: 'M3 3l14 14M7.8 4.8A8 8 0 0 1 10 4.5c5.2 0 8.2 5.5 8.2 5.5a14 14 0 0 1-2.3 2.9M5 6.3A13 13 0 0 0 1.8 10s3 5.5 8.2 5.500a8 8 0 0 0 3.6-.9',
  open: 'M11.5 3.500h5v5M16.5 3.500L9 11M14.5 11.500v5h-11v-11h5',
  warning: 'M10 3L18 16.500H2zM10 8v4M10 14.300h.01',
  edit: 'M3.5 16.5l.8-3.6L13.6 3.600l2.800 2.800-9.300 9.300zM11.600 5.600l2.800 2.800',
  star: 'M10 2.500l2.3 4.8 5.2.7-3.8 3.6.9 5.200L10 14.300l-4.6 2.5.9-5.200L2.5 8l5.2-.7z',
};
const NS = 'http://www.w3.org/2000/svg';

/** Ohne `label` ist das Icon nur Beiwerk und für Screenreader unsichtbar. */
export function icon(name, { label, className = '' } = {}) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('class', `icon ${className}`);
  if (label) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label); } else svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}

export function setLabel(button, name, text) {
  if (button.classList.contains('icon-only')) {
    button.title = text;
    button.setAttribute('aria-label', text);
    button.replaceChildren(icon(name));
  } else button.replaceChildren(icon(name), text);
}

/** Setzt die Icons für alle Elemente mit data-icon im festen HTML. */
export function initIcons() {
  for (const node of document.querySelectorAll('[data-icon]')) node.prepend(icon(node.dataset.icon));
}
