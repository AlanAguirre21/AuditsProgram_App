/** Data-Hub timestamps: 'YYYY-MM-DD HH:MM:SS' in the plant's time zone (America/Mexico_City). */
import { APP_TZ } from '../utils/dates.js';

const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

export function toLocalText(date) {
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

/** Inverse of toLocalText. Returns an invalid Date when the text is not a timestamp. */
export function fromLocalText(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(text);
  if (!m) return new Date(text);
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  const base = Date.UTC(y, mo - 1, d, h, mi, s);
  // UTC-6 today; UTC-5 during the summer time that Mexico used until 2022.
  for (const offset of [6, 5, 7]) {
    const candidate = new Date(base + offset * 3_600_000);
    if (toLocalText(candidate) === text) return candidate;
  }
  return new Date(NaN);
}
