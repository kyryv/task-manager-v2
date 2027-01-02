// Icon set (design rule, board 06): one outline family on a 16 px grid, 1.5 px stroke at every size,
// round ends and corners. Sizes: 12 (calendar days), 16 (default), 20 (header actions), 32 (Folders desktop).
// The only filled icon is "done".

// Item types and statuses — reserved, never offered as folder icons.
export const TYPE_ICONS = {
  task: '<circle cx="8" cy="8" r="5.75"/>',
  done: '<circle cx="8" cy="8" r="6.5" fill="currentColor" stroke="none"/><path d="m5.1 8.1 2 2 3.8-4" stroke="var(--icon-on-fill, #0A1A20)"/>',
  deadline: '<path d="M3.5 14.5V2.25h8.5l-1.75 3.1 1.75 3.15H3.5"/>',
  overdue: '<path d="M8 1.75 14.25 8 8 14.25 1.75 8Z"/><path d="M8 5.3v3.2M8 10.7v.05"/>',
  repeat: '<path d="M2.75 7A5.25 5.25 0 0 1 12.4 4.6M13.25 2.25v3h-3M13.25 9A5.25 5.25 0 0 1 3.6 11.4M2.75 13.75v-3h3"/>',
  habit: '<path d="M8 14.25V8"/><path d="M8 8C8 5 6 3.5 3 3.5c0 3 2 4.5 5 4.5zM8 9.5c0-2.5 1.8-4 4.75-4 0 2.6-1.8 4-4.75 4z"/>',
  quest: '<circle cx="8" cy="8" r="5.75"/><circle cx="8" cy="8" r="2.25"/>',
  reminder: '<path d="M4 6.75a4 4 0 0 1 8 0c0 4 1.5 5.25 1.5 5.25h-11S4 10.75 4 6.75"/><path d="M6.6 14.1a1.6 1.6 0 0 0 2.8 0"/>',
  lock: '<rect x="3.25" y="7" width="9.5" height="6.75" rx="1.5"/><path d="M5.25 7V5a2.75 2.75 0 0 1 5.5 0v2"/>',
  time: '<circle cx="8" cy="8" r="5.75"/><path d="M8 4.75V8l2.25 1.4"/>',
  online: '<rect x="1.75" y="4.5" width="8.5" height="7" rx="1.5"/><path d="m10.25 7 4-2.25v6.5l-4-2.25"/>',
  map: '<path d="M1.75 4.25 6 2.5l4 1.75 4.25-1.75v9.25L10 13.5l-4-1.75-4.25 1.75z"/><path d="M6 2.5v9.25M10 4.25v9.25"/>',
  offline: '<path d="M8 14.25s4.75-4.3 4.75-8A4.75 4.75 0 0 0 3.25 6.25c0 3.7 4.75 8 4.75 8z"/><circle cx="8" cy="6.25" r="1.6"/>',
  holiday: '<path d="M8 1.9l1.75 3.55 3.9.57-2.83 2.76.67 3.88L8 10.82l-3.49 1.84.67-3.88L2.35 6.02l3.9-.57z"/>',
  birthday: '<path d="M2.5 14h11V9.25a1.5 1.5 0 0 0-1.5-1.5H4a1.5 1.5 0 0 0-1.5 1.5z"/><path d="M2.5 11.2c1.2.8 2.3.8 3.5 0s2.3-.8 3.5 0 2.3.8 3.5 0M8 7.75V5.5M8 2.5v.5"/>',
  search: '<circle cx="7" cy="7" r="4.5"/><path d="m10.4 10.4 3.35 3.35"/>',
  help: '<circle cx="8" cy="8" r="5.75"/><path d="M6.3 6.3a1.8 1.8 0 0 1 3.45.6c0 1.2-1.75 1.5-1.75 2.6M8 11.4v.05"/>',
  cloud: '<path d="M4.5 12.5h7a3 3 0 0 0 .3-6A4 4 0 0 0 4 7a2.75 2.75 0 0 0 .5 5.5z"/>',
  cloudoff: '<path d="M4.5 12.5h7a3 3 0 0 0 1.6-5.5M10.6 4.3A4 4 0 0 0 4 7a2.75 2.75 0 0 0 .5 5.5M2.5 2.5l11 11"/>',
  signout: '<path d="M6 2.75H3.75a1 1 0 0 0-1 1v8.5a1 1 0 0 0 1 1H6M10.5 11 13.5 8l-3-3M13.5 8H6"/>',
  folder: '<path d="M1.75 4.25a1.5 1.5 0 0 1 1.5-1.5h3l1.5 1.75h5a1.5 1.5 0 0 1 1.5 1.5v6.25a1.5 1.5 0 0 1-1.5 1.5h-9.5a1.5 1.5 0 0 1-1.5-1.5z"/>',
  inbox: '<path d="M2 9.5 3.6 3.6A1.5 1.5 0 0 1 5 2.5h6a1.5 1.5 0 0 1 1.4 1.1L14 9.5V12a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 12z"/><path d="M2 9.5h3.25l1 1.5h3.5l1-1.5H14"/>',
  calendar: '<rect x="2" y="3" width="12" height="11" rx="1.5"/><path d="M2 6.5h12M5 1.75v2.5M11 1.75v2.5"/>',
  left: '<path d="m9.75 4.75-3.25 3.25 3.25 3.25"/>',
  right: '<path d="m6.25 4.75 3.25 3.25-3.25 3.25"/>',
  close: '<path d="m4 4 8 8M12 4l-8 8"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  minus: '<path d="M3 8h10"/>',
  back: '<path d="M13.25 8H2.75M7 3.75 2.75 8 7 12.25"/>',
  up: '<path d="M8 13.5V2.75M3.75 7 8 2.75 12.25 7"/>',
  more: '<path d="M3.5 8h.01M8 8h.01M12.5 8h.01" stroke-width="2.25"/>',
  gear: '<path d="M8.15 1.35h-.3a1.3 1.3 0 0 0-1.3 1.3v.1a1.3 1.3 0 0 1-.65 1.15l-.3.15a1.3 1.3 0 0 1-1.3 0l-.1-.05a1.3 1.3 0 0 0-1.8.5l-.15.25a1.3 1.3 0 0 0 .5 1.8l.1.05a1.3 1.3 0 0 1 .65 1.15v.35a1.3 1.3 0 0 1-.65 1.15l-.1.05a1.3 1.3 0 0 0-.5 1.8l.15.25a1.3 1.3 0 0 0 1.8.5l.1-.05a1.3 1.3 0 0 1 1.3 0l.3.15a1.3 1.3 0 0 1 .65 1.15v.1a1.3 1.3 0 0 0 1.3 1.3h.3a1.3 1.3 0 0 0 1.3-1.3v-.1a1.3 1.3 0 0 1 .65-1.15l.3-.15a1.3 1.3 0 0 1 1.3 0l.1.05a1.3 1.3 0 0 0 1.8-.5l.15-.25a1.3 1.3 0 0 0-.5-1.8l-.1-.05a1.3 1.3 0 0 1-.65-1.15v-.35a1.3 1.3 0 0 1 .65-1.15l.1-.05a1.3 1.3 0 0 0 .5-1.8l-.15-.25a1.3 1.3 0 0 0-1.8-.5l-.1.05a1.3 1.3 0 0 1-1.3 0l-.3-.15a1.3 1.3 0 0 1-.65-1.15v-.1a1.3 1.3 0 0 0-1.3-1.3z"/><circle cx="8" cy="8" r="2"/>',
  checkbox: '<rect x="2.25" y="2.25" width="11.5" height="11.5" rx="2"/><path d="m5.25 8.1 1.9 1.9 3.6-3.8"/>',
  trash: '<path d="M2.25 4h11.5M6 4V3a.75.75 0 0 1 .75-.75h2.5A.75.75 0 0 1 10 3v1M3.6 4l.75 8.8a1 1 0 0 0 1 .95h5.3a1 1 0 0 0 1-.95L12.4 4M6.3 6.7v4.6M8 6.7v4.6M9.7 6.7v4.6"/>',
  edit: '<path d="M10.6 2.9a1.6 1.6 0 0 1 2.3 0l.2.2a1.6 1.6 0 0 1 0 2.3L6 12.5l-3.25.75.75-3.25zM9.4 4.1l2.5 2.5"/>',
  unfold: '<path d="m4.75 6.25 3.25 3.25 3.25-3.25"/>',
  after: '<path d="M8 2.25 14.25 13.25H1.75Z"/><path d="M8 6.5v3.2M8 11.4v.05"/>',
  link: '<path d="M6.5 9.5 9.5 6.5M7.25 4.6l1.6-1.6a2.9 2.9 0 0 1 4.15 4.15l-1.6 1.6M8.75 11.4 7.15 13A2.9 2.9 0 0 1 3 8.85l1.6-1.6"/>',
  shared: '<circle cx="6" cy="8" r="3.9"/><circle cx="10" cy="8" r="3.9"/>',
  check: '<path d="m3 8.4 3.2 3.2 6.8-6.8"/>',
  down: '<path d="M8 2.5v10.5M3.75 8.75 8 13l4.25-4.25"/>',
  trophy: '<path d="M5 2.5h6V6a3 3 0 0 1-6 0zM5 3.5H2.75a2.25 2.25 0 0 0 2.4 3M11 3.5h2.25a2.25 2.25 0 0 1-2.4 3M8 9v2.75M5.5 13.5h5"/>',
};

// Folder icons the user can pick for a folder (frame K). Drawn in the folder's colour.
export const FOLDER_ICONS = {
  briefcase: ['Work', '<rect x="2" y="5" width="12" height="8.5" rx="1.5"/><path d="M6 5V3.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V5M2 9h12"/>'],
  cap: ['Study', '<path d="M8 3 1.5 6 8 9l6.5-3z"/><path d="M4.25 7.4v3.1C5 11.6 6.4 12.3 8 12.3s3-.7 3.75-1.8V7.4M14.5 6v4"/>'],
  user: ['Personal', '<circle cx="8" cy="5.5" r="2.75"/><path d="M2.75 14c.4-2.9 2.6-4.5 5.25-4.5s4.85 1.6 5.25 4.5"/>'],
  home: ['Home', '<path d="M2.5 7 8 2.5 13.5 7v6a1 1 0 0 1-1 1h-3v-4h-3v4h-3a1 1 0 0 1-1-1z"/>'],
  heart: ['Love', '<path d="M8 13.5S2 10 2 6a3 3 0 0 1 6-1 3 3 0 0 1 6 1c0 4-6 7.5-6 7.5z"/>'],
  users: ['Family', '<circle cx="6" cy="5.5" r="2.25"/><path d="M1.75 13.5c.3-2.4 2-3.75 4.25-3.75s3.95 1.35 4.25 3.75M10.5 3.4a2.25 2.25 0 0 1 0 4.3M12 9.9c1.3.5 2.1 1.7 2.25 3.6"/>'],
  dumbbell: ['Fitness', '<path d="M1.5 8h13M3.5 5.5v5M5.5 4v8M10.5 4v8M12.5 5.5v5"/>'],
  pulse: ['Health', '<path d="M1.75 8h2.75L6 4.5l2.5 7 1.75-3.5h4"/>'],
  book: ['Reading', '<path d="M2.5 3h4A1.5 1.5 0 0 1 8 4.5v9a1.5 1.5 0 0 0-1.5-1.5h-4zM13.5 3h-4A1.5 1.5 0 0 0 8 4.5v9a1.5 1.5 0 0 1 1.5-1.5h4z"/>'],
  code: ['Code', '<path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5M9 3l-2 10"/>'],
  palette: ['Art', '<path d="M8 2a6 6 0 0 0 0 12c.9 0 1.3-.6 1.3-1.2 0-.9-.8-1.1-.8-1.9 0-.6.5-1 1.1-1H11a3 3 0 0 0 3-3C14 4.3 11.3 2 8 2z"/><path d="M5 7.2v.05M7.5 4.9v.05M10.5 5.9v.05"/>'],
  music: ['Music', '<path d="M6 12V3.5l7-1.5V10.5"/><circle cx="4.25" cy="12" r="1.75"/><circle cx="11.25" cy="10.5" r="1.75"/>'],
  camera: ['Photo', '<path d="M2 5.5A1.5 1.5 0 0 1 3.5 4H5l1-1.5h4L11 4h1.5A1.5 1.5 0 0 1 14 5.5v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z"/><circle cx="8" cy="8.5" r="2.25"/>'],
  game: ['Games', '<rect x="1.75" y="5" width="12.5" height="7" rx="3.5"/><path d="M5 7.25v2.5M3.75 8.5h2.5M10.5 7.75v.05M11.75 9.25v.05"/>'],
  plane: ['Travel', '<path d="M14 2 2 7l5 2 2 5z"/><path d="m7 9 3.5-3.5"/>'],
  globe: ['Languages', '<circle cx="8" cy="8" r="5.75"/><path d="M2.25 8h11.5M8 2.25c1.6 1.6 2.4 3.5 2.4 5.75S9.6 12.15 8 13.75C6.4 12.15 5.6 10.25 5.6 8S6.4 3.85 8 2.25"/>'],
  car: ['Car', '<path d="M2.5 10.5v-2l1.5-4h8l1.5 4v2a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1zM2.5 8.5h11M4.75 11.5v1.25M11.25 11.5v1.25"/>'],
  cart: ['Shopping', '<path d="M1.5 2h2l1.6 8.2a1 1 0 0 0 1 .8h6a1 1 0 0 0 1-.8L14.5 5H4.3"/><circle cx="6.5" cy="13.5" r=".9"/><circle cx="12" cy="13.5" r=".9"/>'],
  wallet: ['Money', '<path d="M2 4.5A1.5 1.5 0 0 1 3.5 3H12v2"/><rect x="2" y="5" width="12" height="8.5" rx="1.5"/><path d="M14 8h-2.5a1.25 1.25 0 0 0 0 2.5H14"/>'],
  food: ['Food', '<path d="M4 2v4.5a1.5 1.5 0 0 0 3 0V2M5.5 2v12M11.5 14V2c-1.7 1-2.5 3-2.5 5.5h2.5"/>'],
  coffee: ['Coffee', '<path d="M2.5 6h9v4a3.5 3.5 0 0 1-3.5 3.5H6A3.5 3.5 0 0 1 2.5 10zM11.5 7h1a1.75 1.75 0 0 1 0 3.5h-1M5 2.5V4M8 2.5V4"/>'],
  leaf: ['Garden', '<path d="M3 13C3 7 6.5 3 13.5 2.5 13 9.5 9 13 3 13z"/><path d="M3 13 9 7"/>'],
  paw: ['Pets', '<path d="M4 6.25v.05M6.5 3.5v.05M9.5 3.5v.05M12 6.25v.05" stroke-width="3"/><path d="M8 8c-2 0-3.75 2.2-3.75 3.7 0 1.3 1.2 1.8 2.2 1.5.7-.2 1-.4 1.55-.4s.85.2 1.55.4c1 .3 2.2-.2 2.2-1.5C11.75 10.2 10 8 8 8z"/>'],
  wrench: ['Repairs', '<path d="M9.8 2.6a3.5 3.5 0 0 0-3.9 4.7l-3.6 3.6a1.4 1.4 0 0 0 2 2l3.6-3.6a3.5 3.5 0 0 0 4.7-3.9l-2 2-1.8-.5-.5-1.8z"/>'],
  bulb: ['Ideas', '<path d="M6 12h4M6.5 14h3M8 2a4 4 0 0 0-2.5 7.1c.4.4.5.9.5 1.4V11h4v-.5c0-.5.1-1 .5-1.4A4 4 0 0 0 8 2z"/>'],
  star: ['Favourites', '<path d="m8 2 1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3l-3.7 2 .8-4.1L2 6.3l4.2-.5z"/>'],
};

// Returns an <svg> string. The stroke stays 1.5 px at any size.
export function icon(name, size = 16, label = '') {
  const body = TYPE_ICONS[name] || (FOLDER_ICONS[name] && FOLDER_ICONS[name][1]) || TYPE_ICONS.folder;
  const sw = (1.5 * 16 / size).toFixed(3);
  const a11y = label ? `role="img" aria-label="${label.replace(/"/g, '&quot;')}"` : 'aria-hidden="true"';
  return `<svg class="ic" data-i="${name}" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" ${a11y}>${body}</svg>`;
}

// Folders desktop icon (Figma, desktop A): a folder outline at 32 px with the folder's own symbol inside.
const FOLDER_OUTLINE = 'M4 8.67A2 2 0 0 1 6 6.67h6L14.67 10H26a2 2 0 0 1 2 2v12.67a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z';
export function deskIcon(name, { dashed = false } = {}) {
  const inner = name === 'plus' ? '<path d="M8 4.5v7M4.5 8h7"/>' : name && name !== 'folder' ? ((FOLDER_ICONS[name] && FOLDER_ICONS[name][1]) || TYPE_ICONS[name] || '') : '';
  return `<svg class="ic" width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`
    + `<path d="${FOLDER_OUTLINE}"${dashed ? ' stroke-dasharray="2.6 2.4"' : ''}/>${inner ? `<g transform="translate(11.2 13.6) scale(0.6)" stroke-width="2.5">${inner}</g>` : ''}</svg>`;
}
// ?v=1.0.135 (sw.js checks it)
