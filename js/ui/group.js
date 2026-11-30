import { el, header, askExercise, confirmAction, chooseAction, attempt } from './dom.js';
import { formatDay } from '../format.js';

export async function renderGroup(ctx, { id }) {
  const group = await ctx.store.getGroup(id);
  if (!group) return null;
  const exercises = await ctx.store.listExercises(id);

  const add = () => attempt(async () => {
    const input = await askExercise({ title: 'Nuovo esercizio', confirmLabel: 'Crea' });
    if (!input) return;
    await ctx.store.addExercise(id, input.name, input.type);
    await ctx.rerender();
  });

  const more = (exercise) => attempt(async () => {
    const choice = await chooseAction(exercise.name, [{ id: 'edit', label: 'Modifica' }, { id: 'delete', label: 'Elimina' }]);
    const hasHistory = exercise.lastDate !== null;
    if (choice === 'edit') {
      const input = await askExercise({
        title: 'Modifica esercizio', confirmLabel: 'Salva',
        name: exercise.name, type: exercise.type, typeLocked: hasHistory,
      });
      if (!input) return;
      await ctx.store.renameExercise(exercise.id, input.name);
      if (!hasHistory) await ctx.store.changeExerciseType(exercise.id, input.type);
    } else if (choice === 'delete') {
      const message = `Eliminare "${exercise.name}" e tutto il suo storico?`;
      if (hasHistory && !(await confirmAction({ message, confirmLabel: 'Elimina' }))) return;
      await ctx.store.deleteExercise(exercise.id);
    } else return;
    await ctx.rerender();
  });

  const last = (exercise) => (exercise.lastDate ? `ultima: ${formatDay(exercise.lastDate, ctx.today())}` : 'mai fatto');

  return el('section', { class: 'screen' },
    header(group.name, '#/'),
    exercises.length === 0 && el('p', { class: 'empty' }, 'Nessun esercizio.'),
    el('ul', { class: 'list' }, exercises.map((exercise) => el('li', { class: 'row' },
      el('a', { href: `#/exercise/${exercise.id}` },
        el('span', { class: 'name' }, exercise.name),
        el('small', {}, last(exercise))),
      el('button', { type: 'button', class: 'more', 'data-action': 'more', 'aria-label': `Azioni per ${exercise.name}`, onclick: () => more(exercise) }, '⋯')))),
    el('button', { type: 'button', class: 'wide', 'data-action': 'add-exercise', onclick: add }, '+ Aggiungi esercizio'));
}
