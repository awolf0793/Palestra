import { isValidISODate, parseDecimal, parseInteger, formatNumber } from './format.js';

export const TYPES = { weight: 'Peso e ripetizioni', bodyweight: 'Corpo libero', time: 'A tempo' };
export const FIELDS = { weight: ['weight', 'reps'], bodyweight: ['reps', 'extra'], time: ['seconds'] };

/** Una riga dell'editor: testo così come digitato. */
export const emptyRow = () => ({ weight: '', reps: '', extra: '', seconds: '' });

export function rowsFromSets(type, sets) {
  return sets.map((set) => {
    if (type === 'weight') return { ...emptyRow(), weight: formatNumber(set.weightKg), reps: String(set.reps) };
    if (type === 'bodyweight') {
      return { ...emptyRow(), reps: String(set.reps), extra: set.extraKg ? formatNumber(set.extraKg) : '' };
    }
    return { ...emptyRow(), seconds: String(set.seconds) };
  });
}

const positive = (number) => (number >= 1 ? number : null);

// Per ogni campo: chiave nella serie salvata e lettura del testo (`null` = non valido).
const READERS = {
  weight: ['weightKg', parseDecimal],
  reps: ['reps', (text) => positive(parseInteger(text))],
  extra: ['extraKg', parseDecimal],
  seconds: ['seconds', (text) => positive(parseInteger(text))],
};

export function validateRows(type, rows) {
  const errors = [];
  const sets = rows.map((row, index) => {
    const set = {};
    for (const field of FIELDS[type]) {
      const optional = field === 'extra';
      if (optional && row[field].trim() === '') continue;
      const [key, read] = READERS[field];
      const value = read(row[field]);
      if (value === null) errors.push({ index, field });
      else if (!(optional && value === 0)) set[key] = value;
    }
    return set;
  });
  return rows.length > 0 && errors.length === 0 ? { ok: true, sets } : { ok: false, errors };
}

const formatDuration = (seconds) => (seconds < 60
  ? `${seconds} s`
  : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);

export function formatSet(type, set) {
  if (type === 'weight') return `${formatNumber(set.weightKg)}×${set.reps}`;
  if (type === 'bodyweight') return set.extraKg ? `${set.reps} +${formatNumber(set.extraKg)}kg` : String(set.reps);
  return formatDuration(set.seconds);
}

const latest = (items, key) => items.reduce((best, item) => (!best || item[key] > best[key] ? item : best), null);

/** Cosa mostrare nella schermata di un esercizio per una certa data. */
export function buildEditor({ type, workouts, drafts, today, date }) {
  // All'apertura si salta solo a una bozza di oggi o di un giorno non ancora salvato:
  // le modifiche a una registrazione passata non devono prendere il posto di oggi.
  const resumable = drafts.filter((d) => d.date === today || !workouts.some((w) => w.date === d.date));
  const day = date ?? latest(resumable, 'updatedAt')?.date ?? today;
  const draft = drafts.find((d) => d.date === day);
  const existing = workouts.find((w) => w.date === day) ?? null;
  const previous = latest(workouts.filter((w) => w.date < day), 'date');
  const source = existing ?? previous;
  const rows = draft?.rows ?? (source ? rowsFromSets(type, source.sets) : [emptyRow()]);
  return { date: day, rows, previous, existing, dirty: Boolean(draft) };
}

export function changeDate({ fromDate, toDate, dirty, workouts, drafts, today }) {
  if (!isValidISODate(toDate) || toDate > today) return { ok: false };
  const saved = (day) => workouts.some((w) => w.date === day);
  const moveDraft = dirty && !saved(fromDate) && !saved(toDate) && !drafts.some((d) => d.date === toDate);
  return { ok: true, moveDraft };
}
