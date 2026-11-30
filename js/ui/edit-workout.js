import { el, header, confirmAction, attempt } from './dom.js';
import { createSetEditor } from './set-editor.js';
import { rowsFromSets, validateRows, changeDate } from '../sets.js';
import { formatDay } from '../format.js';

export async function renderEditWorkout(ctx, { id, workoutId }) {
  const [exercise, workout] = await Promise.all([ctx.store.getExercise(id), ctx.store.getWorkout(workoutId)]);
  if (!exercise || workout?.exerciseId !== id) return null;
  const { type } = exercise;
  const draft = (await ctx.store.listDrafts(id)).find((d) => d.date === workout.date);
  const today = ctx.today();
  const back = `#/exercise/${id}`;
  let date = workout.date;

  const status = el('p', { role: 'status' });
  const badge = el('span', { class: 'badge', hidden: !draft }, 'non salvata');
  const discard = el('button', {
    type: 'button', class: 'link', 'data-action': 'discard', hidden: !draft,
    onclick: () => attempt(async () => {
      await ctx.store.deleteDraft(id, workout.date);
      await ctx.rerender();
    }),
  }, 'Annulla modifiche');

  const editor = createSetEditor({
    type,
    rows: draft?.rows ?? rowsFromSets(type, workout.sets),
    onChange: (rows) => {
      badge.hidden = false;
      discard.hidden = false;
      status.textContent = '';
      ctx.store.putDraft(id, workout.date, rows).catch((error) => {
        console.error(error);
        status.textContent = 'Bozza non salvata: premi Salva per non perdere le serie.';
      });
    },
  });

  const dateInput = el('input', { type: 'date', name: 'date', max: today, 'aria-label': 'Data' });
  dateInput.value = date;
  dateInput.addEventListener('change', () => {
    // Qui la data sposta la registrazione: conta solo che sia valida e non futura.
    const { ok } = changeDate({ fromDate: date, toDate: dateInput.value, dirty: false, workouts: [], drafts: [], today });
    if (ok) date = dateInput.value;
    else dateInput.value = date;
  });

  async function save() {
    const result = validateRows(type, editor.rows());
    if (!result.ok) {
      editor.showErrors(result.errors);
      status.textContent = result.errors.length > 0 ? 'Controlla i campi evidenziati.' : 'Serve almeno una serie.';
      return;
    }
    try {
      await ctx.store.updateWorkout(workoutId, date, result.sets);
    } catch (error) {
      if (error.name !== 'DateTakenError') console.error(error);
      status.textContent = error.name === 'DateTakenError' ? error.message : 'Salvataggio non riuscito. Riprova.';
      return;
    }
    ctx.navigate(back);
  }

  async function remove() {
    const message = `Eliminare la registrazione del ${formatDay(workout.date, today)}?`;
    if (!(await confirmAction({ message, confirmLabel: 'Elimina' }))) return;
    await ctx.store.deleteWorkout(workoutId);
    ctx.navigate(back);
  }

  return el('section', { class: 'screen' },
    header(exercise.name, back),
    el('div', { class: 'editor' },
      el('div', { class: 'editor-head' }, el('h2', {}, 'Modifica'), dateInput),
      el('div', { class: 'draft-bar' }, badge, discard),
      editor.element,
      el('button', { type: 'button', class: 'wide primary', 'data-action': 'save', onclick: () => attempt(save) }, 'Salva modifiche'),
      status),
    el('button', { type: 'button', class: 'wide danger', 'data-action': 'delete', onclick: () => attempt(remove) }, 'Elimina registrazione'));
}
