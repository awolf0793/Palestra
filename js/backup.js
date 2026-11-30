import { isValidISODate, todayISO } from './format.js';
import { TYPES } from './sets.js';

const APP = 'palestra';
const VERSION = 1;
const REMINDER_MS = 30 * 24 * 60 * 60 * 1000;

export function buildBackup({ groups, exercises, workouts }, now) {
  return { app: APP, version: VERSION, exportedAt: now.toISOString(), groups, exercises, workouts };
}

export const backupFilename = (now) => `palestra-backup-${todayISO(now)}.json`;

export const summarize = (backup) => ({
  exportedAt: backup.exportedAt, exercises: backup.exercises.length, workouts: backup.workouts.length,
});

class Damaged extends Error {}
function ensure(condition) {
  if (!condition) throw new Damaged();
}

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isTime = (v) => typeof v === 'string' && Number.isFinite(Date.parse(v));
const isWeight = (v) => Number.isFinite(v) && v >= 0;
const isCount = (v) => Number.isSafeInteger(v) && v >= 1;

/** Controlla un elenco e ne copia gli elementi; gli id devono essere unici. */
function list(items, copy) {
  ensure(Array.isArray(items));
  const ids = new Set();
  return items.map((item) => {
    ensure(isObject(item) && isText(item.id) && !ids.has(item.id));
    ids.add(item.id);
    return copy(item);
  });
}

function copySet(type, set) {
  ensure(isObject(set));
  if (type === 'time') {
    ensure(isCount(set.seconds));
    return { seconds: set.seconds };
  }
  ensure(isCount(set.reps));
  if (type === 'weight') {
    ensure(isWeight(set.weightKg));
    return { weightKg: set.weightKg, reps: set.reps };
  }
  if (set.extraKg === undefined) return { reps: set.reps };
  ensure(isWeight(set.extraKg));
  return set.extraKg === 0 ? { reps: set.reps } : { reps: set.reps, extraKg: set.extraKg };
}

function copyData(data) {
  ensure(data.version === VERSION && isTime(data.exportedAt));
  const groups = list(data.groups, ({ id, name, order }) => {
    ensure(isText(name) && Number.isFinite(order));
    return { id, name: name.trim(), order };
  });
  const groupIds = new Set(groups.map((g) => g.id));
  const exercises = list(data.exercises, ({ id, groupId, name, type, createdAt }) => {
    ensure(groupIds.has(groupId) && isText(name) && Object.hasOwn(TYPES, type) && isTime(createdAt));
    return { id, groupId, name: name.trim(), type, createdAt };
  });
  const types = new Map(exercises.map((e) => [e.id, e.type]));
  const days = new Set();
  const workouts = list(data.workouts, ({ id, exerciseId, date, sets, createdAt, updatedAt }) => {
    ensure(types.has(exerciseId) && isValidISODate(date) && isTime(createdAt) && isTime(updatedAt));
    ensure(Array.isArray(sets) && sets.length > 0);
    const day = JSON.stringify([exerciseId, date]);
    ensure(!days.has(day));
    days.add(day);
    return { id, exerciseId, date, sets: sets.map((s) => copySet(types.get(exerciseId), s)), createdAt, updatedAt };
  });
  return { app: APP, version: VERSION, exportedAt: data.exportedAt, groups, exercises, workouts };
}

export function parseBackup(text) {
  const fail = (error) => ({ ok: false, error });
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return fail('Il file non è un backup leggibile.');
  }
  if (!isObject(data) || data.app !== APP) return fail('Il file non è un backup di questa app.');
  if (data.version > VERSION) return fail("Backup creato da una versione più recente dell'app.");
  try {
    return { ok: true, backup: copyData(data) };
  } catch (error) {
    if (error instanceof Damaged) return fail('Il backup è danneggiato.');
    throw error;
  }
}

/** Vero se ci sono registrazioni non esportate e sono passati più di 30 giorni. */
export function needsReminder({ workouts, lastBackupAt, now }) {
  const since = lastBackupAt ? Date.parse(lastBackupAt) : null;
  const pending = workouts.filter((w) => since === null || Date.parse(w.updatedAt) > since);
  if (pending.length === 0) return false;
  const reference = since ?? Math.min(...pending.map((w) => Date.parse(w.createdAt)));
  return now.getTime() - reference > REMINDER_MS;
}

/**
 * Apre il foglio di condivisione, o scarica il file se non si può.
 * `share` viene chiamata prima di qualsiasi attesa: iOS lo richiede.
 */
export async function shareFile(file, { share, canShare, download }) {
  const data = { files: [file] };
  if (share && canShare?.(data)) {
    try {
      await share(data);
      return 'shared';
    } catch (error) {
      if (error.name === 'AbortError') return 'cancelled';
    }
  }
  download(file);
  return 'downloaded';
}
