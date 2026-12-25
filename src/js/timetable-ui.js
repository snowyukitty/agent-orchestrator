// The timetable: every saved trip that has a time, in the order it leaves.
// The clock itself (when something is due, and whether it may run) stays in
// app.js and schedule.mjs. This file only says it.
import { language, words } from './words.js';

const esc = (text) => { const el = document.createElement('span'); el.textContent = String(text ?? ''); return el.innerHTML.replaceAll('"', '&quot;'); };
const dayOf = (at) => { const d = new Date(at); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };

export const clockTime = at => new Date(at).toLocaleTimeString(language(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const clockDay = at => new Date(at).toLocaleDateString(language(), { weekday: 'short', month: 'short', day: 'numeric' });

/** Which part of the board a departure belongs to. */
export function boardPart(target, now, gone) {
  if (!target) return 'broken';
  if (gone) return 'past';
  const days = Math.round((dayOf(target) - dayOf(now)) / 86_400_000);
  return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : 'later';
}

/** "in 03:21:10" on the day itself, "in 4 days" before that. */
export function untilLeaving(target, now, clock) {
  const all = words(), days = Math.round((dayOf(target) - dayOf(now)) / 86_400_000);
  return all.timetable.in(days > 1 ? all.trips.days(days) : clock);
}

/** @param rows [{ id, name, target, daily, gone, blocks }] */
export function timetableHtml(rows, now, mini) {
  const w = words().timetable;
  if (!rows.length) return `<div class="sheet-empty">${mini([])}<b>${esc(w.none)}</b><p>${esc(w.noneHow)}</p></div>`;
  const parts = new Map(['today', 'tomorrow', 'later', 'past', 'broken'].map(key => [key, []]));
  for (const row of [...rows].sort((a, b) => a.target - b.target)) parts.get(boardPart(row.target, now, row.gone)).push(row);
  return [...parts].filter(([, list]) => list.length).map(([key, list]) => `<h4>${esc(w[key])}</h4>` + list.map((row) => {
    const id = esc(row.id), dated = key === 'later' || key === 'past';
    return `<article class="departure ${key}" data-job-id="${id}"><p class="departure-time">${row.target ? `<b>${esc(clockTime(row.target))}</b>${dated ? `<small>${esc(clockDay(row.target))}</small>` : ''}` : '<b>?</b>'}</p>`
      + `<div class="departure-main">${mini(row.blocks)}<h5>${esc(row.name)}</h5><p>${esc(row.daily ? w.daily : w.once)} · <span class="sched-countdown" data-job-id="${id}"></span></p></div>`
      + `<button class="btn quiet btn-sm" type="button" data-open-job="${id}" aria-label="${esc(`${w.open}: ${row.name}`)}">${esc(w.open)}</button></article>`;
  }).join('')).join('');
}
