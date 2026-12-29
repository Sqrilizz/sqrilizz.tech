const CLIENT_ICONS = {
  discord: true,
  spotify: true,
  "music-2": false,
  "arrow-up": false,
  "arrow-up-right": false,
  "minimize-2": false,
  "maximize-2": false,
  plus: false,
  "loader-circle": false,
  "sticky-note": false,
  pencil: false,
  "trash-2": false,
  heart: false,
  x: false,
  "circle-alert": false,
  "circle-check-big": false,
};

export function iconSvg(name, size = 14, className = "") {
  if (!(name in CLIENT_ICONS)) throw new Error("unknown client icon: " + name);
  const presentation = CLIENT_ICONS[name]
    ? 'fill="currentColor"'
    : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  const classAttr = className ? ` class="${className}"` : "";
  return `<svg viewBox="0 0 24 24" ${presentation} aria-hidden="true" width="${size}" height="${size}"${classAttr}><use href="#icon-${name}"></use></svg>`;
}

export const CLIENT_ICON_NAMES = Object.keys(CLIENT_ICONS);
