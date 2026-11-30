import { req, transact } from './db.js';
import { TYPES } from './sets.js';
import { isValidISODate } from './format.js';

export class ValidationError extends Error {
  name = 'ValidationError';
}
export class DateTakenError extends Error {
  name = 'DateTakenError';
}

const DEFAULT_GROUPS = ['Petto', 'Schiena', 'Spalle', 'Bicipiti', 'Tricipiti', 'Gambe', 'Addome'];

function cleanName(name) {
  const clean = String(name).trim();
  if (!clean) throw new ValidationError('Il nome non può essere vuoto.');
  return clean;
}

function checkType(type) {
  if (!Object.hasOwn(TYPES, type)) throw new ValidationError('Tipo di esercizio sconosciuto.');
}

function checkWorkout(date, sets) {
  if (!isValidISODate(date)) throw new ValidationError('Data non valida.');
  if (!Array.isArray(sets) || sets.length === 0) throw new ValidationError('Serve almeno una serie.');
}

async function existing(store, id) {
  const item = await req(store.get(id));
  if (!item) throw new ValidationError('Elemento non trovato.');
  return item;
}

// Errori di una connessione caduta (su iOS succede dopo molto tempo in secondo piano).
const LOST_CONNECTION = new Set(['InvalidStateError', 'UnknownError', 'AbortError']);

export function createStore(db, { now = () => new Date(), newId = () => crypto.randomUUID(), reopen } = {}) {
  let connection = db;
  let reopening = null;

  /** Se la connessione è caduta la riapre e riprova: la transazione fallita non ha scritto nulla. */
  async function run(names, mode, work) {
    const used = connection;
    try {
      return await transact(used, names, mode, work);
    } catch (error) {
      if (!reopen || !LOST_CONNECTION.has(error.name)) throw error;
      if (used === connection) {
        reopening ??= reopen()
          .then((fresh) => { connection.close(); connection = fresh; })
          .finally(() => { reopening = null; });
        await reopening;
      }
      return transact(connection, names, mode, work);
    }
  }

  const read = (names, work) => run(names, 'readonly', work);
  const write = (names, work) => run(names, 'readwrite', work);
  const stamp = () => now().toISOString();

  const patch = (storeName, id, changes) => write([storeName], async (s) => {
    const item = await existing(s[storeName], id);
    await req(s[storeName].put({ ...item, ...changes }));
  });

  const historyStores = ['exercises', 'workouts', 'drafts'];

  async function removeDrafts(drafts, exerciseId) {
    for (const key of await req(drafts.index('exerciseId').getAllKeys(exerciseId))) await req(drafts.delete(key));
  }

  async function removeExercise(s, id) {
    for (const key of await req(s.workouts.index('exerciseId').getAllKeys(id))) await req(s.workouts.delete(key));
    await removeDrafts(s.drafts, id);
    await req(s.exercises.delete(id));
  }

  const workoutAt = (workouts, exerciseId, date) => req(workouts.index('exerciseDate').get([exerciseId, date]));

  return {
    seedDefaults: () => write(['groups', 'meta'], async ({ groups, meta }) => {
      if (await req(meta.get('seeded'))) return;
      for (const [order, name] of DEFAULT_GROUPS.entries()) {
        await req(groups.add({ id: newId(), name, order }));
      }
      await req(meta.put({ key: 'seeded', value: true }));
    }),

    listGroups: () => read(['groups'], async ({ groups }) => (await req(groups.getAll())).sort((a, b) => a.order - b.order)),
    getGroup: (id) => read(['groups'], ({ groups }) => req(groups.get(id))),

    async addGroup(name) {
      const clean = cleanName(name);
      return write(['groups'], async ({ groups }) => {
        const all = await req(groups.getAll());
        const group = { id: newId(), name: clean, order: Math.max(-1, ...all.map((g) => g.order)) + 1 };
        await req(groups.add(group));
        return group;
      });
    },
    renameGroup: async (id, name) => patch('groups', id, { name: cleanName(name) }),

    deleteGroup: (id) => write(['groups', ...historyStores], async (s) => {
      for (const key of await req(s.exercises.index('groupId').getAllKeys(id))) await removeExercise(s, key);
      await req(s.groups.delete(id));
    }),

    listExercises: (groupId) => read(['exercises', 'workouts'], async ({ exercises, workouts }) => {
      const list = await req(exercises.index('groupId').getAll(groupId));
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const result = [];
      for (const exercise of list) {
        const all = await req(workouts.index('exerciseId').getAll(exercise.id));
        const lastDate = all.reduce((last, w) => (!last || w.date > last ? w.date : last), null);
        result.push({ ...exercise, lastDate });
      }
      return result;
    }),
    getExercise: (id) => read(['exercises'], ({ exercises }) => req(exercises.get(id))),

    async addExercise(groupId, name, type) {
      const clean = cleanName(name);
      checkType(type);
      return write(['groups', 'exercises'], async ({ groups, exercises }) => {
        await existing(groups, groupId);
        const exercise = { id: newId(), groupId, name: clean, type, createdAt: stamp() };
        await req(exercises.add(exercise));
        return exercise;
      });
    },
    renameExercise: async (id, name) => patch('exercises', id, { name: cleanName(name) }),
    async changeExerciseType(id, type) {
      checkType(type);
      return write(historyStores, async ({ exercises, workouts, drafts }) => {
        const exercise = await existing(exercises, id);
        if (exercise.type === type) return;
        if (await req(workouts.index('exerciseId').count(id))) {
          throw new ValidationError('Il tipo non si può cambiare: ci sono già registrazioni.');
        }
        await removeDrafts(drafts, id);
        await req(exercises.put({ ...exercise, type }));
      });
    },
    deleteExercise: (id) => write(historyStores, (s) => removeExercise(s, id)),

    listWorkouts: (exerciseId) => read(['workouts'], async ({ workouts }) => (
      (await req(workouts.index('exerciseId').getAll(exerciseId))).sort((a, b) => b.date.localeCompare(a.date))
    )),
    getWorkout: (id) => read(['workouts'], ({ workouts }) => req(workouts.get(id))),

    async saveWorkout(exerciseId, date, sets) {
      checkWorkout(date, sets);
      return write(historyStores, async ({ exercises, workouts, drafts }) => {
        await existing(exercises, exerciseId);
        const old = await workoutAt(workouts, exerciseId, date);
        const time = stamp();
        const workout = { id: old?.id ?? newId(), exerciseId, date, sets, createdAt: old?.createdAt ?? time, updatedAt: time };
        await req(workouts.put(workout));
        await req(drafts.delete([exerciseId, date]));
        return workout;
      });
    },

    async updateWorkout(id, date, sets) {
      checkWorkout(date, sets);
      return write(['workouts', 'drafts'], async ({ workouts, drafts }) => {
        const old = await existing(workouts, id);
        const other = await workoutAt(workouts, old.exerciseId, date);
        if (other && other.id !== id) throw new DateTakenError('In quel giorno esiste già una registrazione.');
        if (date !== old.date && await req(drafts.get([old.exerciseId, date]))) {
          throw new DateTakenError('In quel giorno ci sono serie non salvate.');
        }
        const workout = { ...old, date, sets, updatedAt: stamp() };
        await req(workouts.put(workout));
        await req(drafts.delete([old.exerciseId, old.date]));
        return workout;
      });
    },

    deleteWorkout: (id) => write(['workouts', 'drafts'], async ({ workouts, drafts }) => {
      const old = await req(workouts.get(id));
      if (!old) return;
      await req(workouts.delete(id));
      await req(drafts.delete([old.exerciseId, old.date]));
    }),

    listDrafts: (exerciseId) => read(['drafts'], ({ drafts }) => req(drafts.index('exerciseId').getAll(exerciseId))),
    putDraft: (exerciseId, date, rows) => write(['drafts'], async ({ drafts }) => {
      await req(drafts.put({ exerciseId, date, rows, updatedAt: stamp() }));
    }),
    deleteDraft: (exerciseId, date) => write(['drafts'], async ({ drafts }) => { await req(drafts.delete([exerciseId, date])); }),

    exportData: () => read(['groups', 'exercises', 'workouts'], async (s) => ({
      groups: await req(s.groups.getAll()),
      exercises: await req(s.exercises.getAll()),
      workouts: await req(s.workouts.getAll()),
    })),

    /** Sostituisce tutti i dati: o entra tutto il backup, o non cambia nulla. */
    importData: (backup) => write(['groups', 'exercises', 'workouts', 'drafts', 'meta'], async (s) => {
      for (const name of ['groups', 'exercises', 'workouts', 'drafts']) await req(s[name].clear());
      for (const name of ['groups', 'exercises', 'workouts']) {
        for (const item of backup[name]) await req(s[name].add(item));
      }
      await req(s.meta.put({ key: 'seeded', value: true }));
      await req(s.meta.put({ key: 'lastBackupAt', value: backup.exportedAt }));
    }),

    getMeta: (key) => read(['meta'], async ({ meta }) => (await req(meta.get(key)))?.value),
    setMeta: (key, value) => write(['meta'], async ({ meta }) => { await req(meta.put({ key, value })); }),
  };
}
