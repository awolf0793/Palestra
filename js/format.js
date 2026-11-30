const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const pad = (n) => String(n).padStart(2, '0');

/** Giorno di calendario in ora locale, `YYYY-MM-DD`. */
export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function isValidISODate(value) {
  const match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** `28 nov`, con l'anno solo se diverso da quello di `today`. */
export function formatDay(iso, today) {
  const [year, month, day] = iso.split('-').map(Number);
  const text = `${day} ${MONTHS[month - 1]}`;
  return iso.slice(0, 4) === today.slice(0, 4) ? text : `${text} ${year}`;
}

/** Numero ≥ 0 scritto con virgola o punto; `null` se non valido. */
export function parseDecimal(text) {
  const clean = String(text).trim();
  if (!/^\d+([.,]\d*)?$/.test(clean)) return null;
  const number = Number(clean.replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

/** Intero ≥ 0; `null` se non valido. */
export function parseInteger(text) {
  const clean = String(text).trim();
  if (!/^\d+$/.test(clean)) return null;
  const number = Number(clean);
  return Number.isSafeInteger(number) ? number : null;
}

export function formatNumber(number) {
  return String(number).replace('.', ',');
}
