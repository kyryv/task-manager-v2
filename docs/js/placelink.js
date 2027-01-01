// The place and the link of a task or an event: the fields, and the buttons beside them that open Google Maps or the page.
// The buttons follow the text while you type. Nothing goes to another website before a click.
import { mapLink, webLink } from './model.js?v=1.0.134';
import { icon } from './icons.js?v=1.0.134';
import { showToast } from './toast.js?v=1.0.134';
import { esc } from './helpers.js?v=1.0.134';
import { typedIn } from './sheet.js?v=1.0.134';

const go = (id, ic, title) => `<a class="btn icon" id="${id}" target="_blank" rel="noopener noreferrer" title="${title}" hidden>${icon(ic, 16)}</a>`;
function aim(a, to, label) {
  a.hidden = !to;
  if (to) { a.href = to; a.setAttribute('aria-label', label); } else a.removeAttribute('href');
}
// more: what stands below the field
export const placeRow = (pre, place, hint, more = '') => `<div class="fld"><label class="fld"><span>Place</span><span class="frow addstep"><input type="text" id="${pre}Place" value="${esc(place)}" placeholder="${hint}" autocomplete="off" maxlength="300" aria-label="Place">
        ${go(`${pre}Map`, 'map', 'Open in Google Maps')}</span></label>${more}</div>`;
export function showMap(host, pre) {
  const a = host.querySelector(`#${pre}Map`); if (!a) return;
  const place = host.querySelector(`#${pre}Place`).value, ask = host.querySelector('[data-ask="place"]');
  if (ask) ask.hidden = !!place.trim();
  aim(a, mapLink(place), `Open “${place.trim()}” in Google Maps`);
}
export const linkRow = (pre, link) => `<label class="fld"><span>Link</span><span class="frow addstep"><input type="text" id="${pre}Link" value="${esc(link)}" placeholder="https://…" autocomplete="off" inputmode="url" aria-label="Link">
        ${go(`${pre}Go`, 'link', 'Open the link')}</span></label>`;
export function showLink(host, pre) { const a = host.querySelector(`#${pre}Go`); if (a) { const to = webLink(host.querySelector(`#${pre}Link`).value.trim()); aim(a, to, `Open ${to}`); } }

// The typed link, if it is another one than `old`, else undefined. `typing`: the field is still in use. A link without
// https:// is completed when the field is left.
export function typedLink(id, old, typing) {
  const text = typedIn(id)?.trim(); if (text === undefined || text === old) return undefined;
  const link = webLink(text);
  if (link === null) { if (!typing) showToast(`Not saved: “${text.slice(0, 40)}” is not a web link`); return undefined; }
  return link !== old && !(typing && link !== text) ? link : undefined;
}
// … and is there one that is not completed yet?
export const linkWaits = (id, old) => { const text = typedIn(id), link = text !== undefined && webLink(text.trim()); return !!link && link !== old; };
