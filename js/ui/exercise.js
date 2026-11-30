import { el, header, attempt } from './dom.js';
import { createSetEditor } from './set-editor.js';
import { buildEditor, changeDate, validateRows, formatSet } from '../sets.js';
import { formatDay } from '../format.js';

export async function renderExercise(ctx, { id }) {
  const exercise = await ctx.store.getExercise(id);
  if (!exercise) return null;
  const { type } = exercise;
  const screen = el('section', { class: 'screen' });
  let date; // scelta dalla schermata; all'apertura decide buildEditor

  async function load() {
    const [workouts, drafts] = await Promise.all([ctx.store.listWorkouts(id), ctx.store.listDrafts(id)]);
    return { type, workouts, drafts, today: ctx.today() };
  }

  const setTexts = (workout) => workout.sets.map((set) => formatSet(type, set));

  function lastSection(previous, today) {
    return el('div', { class: 'last' }, previous
      ? [el('h2', {}, `Ultima volta · ${formatDay(previous.date, today)}`), el('p', {}, setTexts(previous).join(' · '))]
      : el('p', { class: 'empty' }, 'Nessuna registrazione precedente.'));
  }

  /** Modifiche non salvate a registrazioni di altri giorni: si riaprono da qui. */
  function pendingEdits({ workouts, drafts, today }, shownDay) {
    return workouts
      .filter((w) => w.date !== shownDay && drafts.some((d) => d.date === w.date))
      .map((w) => el('a', { class: 'pending-edit', href: `#/exercise/${id}/edit/${w.id}` },
        `Modifiche non salvate del ${formatDay(w.date, today)} ›`));
  }

  function editorSection(state, today, message) {
    const day = state.date;
    let dirty = state.dirty;
    const status = el('p', { role: 'status' }, message);
    const badge = el('span', { class: 'badge', hidden: !dirty }, 'non salvata');
    const discard = el('button', {
      type: 'button', class: 'link', 'data-action': 'discard', hidden: !dirty,
      onclick: () => attempt(async () => {
        await ctx.store.deleteDraft(id, day);
        await draw();
      }),
    }, 'Annulla modifiche');

    const editor = createSetEditor({
      type,
      rows: state.rows,
      onChange: (rows) => {
        dirty = true;
        badge.hidden = false;
        discard.hidden = false;
        status.textContent = '';
        ctx.store.putDraft(id, day, rows).catch((error) => {
          console.error(error);
          status.textContent = 'Bozza non salvata: premi Salva per non perdere le serie.';
        });
      },
    });

    const dateInput = el('input', { type: 'date', name: 'date', max: today, 'aria-label': 'Data' });
    dateInput.value = day;
    dateInput.addEventListener('change', () => attempt(async () => {
      const toDate = dateInput.value;
      const verdict = changeDate({ ...(await load()), fromDate: day, toDate, dirty });
      if (!verdict.ok) {
        dateInput.value = day;
        return;
      }
      if (verdict.moveDraft) {
        await ctx.store.putDraft(id, toDate, editor.rows());
        await ctx.store.deleteDraft(id, day);
      }
      date = toDate;
      await draw();
    }));

    async function save() {
      const result = validateRows(type, editor.rows());
      if (!result.ok) {
        editor.showErrors(result.errors);
        status.textContent = result.errors.length > 0 ? 'Controlla i campi evidenziati.' : 'Serve almeno una serie.';
        return;
      }
      try {
        await ctx.store.saveWorkout(id, day, result.sets);
      } catch (error) {
        console.error(error);
        status.textContent = 'Salvataggio non riuscito. Riprova.';
        return;
      }
      await draw('Salvato');
    }

    const label = formatDay(day, today);
    return el('div', { class: 'editor' },
      el('div', { class: 'editor-head' }, el('h2', {}, day === today ? `Oggi · ${label}` : label), dateInput),
      el('div', { class: 'draft-bar' }, badge, discard),
      editor.element,
      el('button', { type: 'button', class: 'wide primary', 'data-action': 'save', onclick: () => attempt(save) }, 'Salva'),
      status);
  }

  function historySection(workouts, today) {
    return el('div', { class: 'history' },
      el('h2', {}, 'Storico'),
      workouts.length === 0 && el('p', { class: 'empty' }, 'Ancora nessuna registrazione.'),
      el('ul', { class: 'list' }, workouts.map((workout) => el('li', { class: 'row' },
        el('a', { class: 'history-item', href: `#/exercise/${id}/edit/${workout.id}` },
          el('small', {}, formatDay(workout.date, today)),
          el('span', { class: 'values' }, setTexts(workout).map((text) => el('span', {}, text))))))));
  }

  async function draw(message = '') {
    const data = await load();
    const state = buildEditor({ ...data, date });
    date = state.date;
    screen.replaceChildren(
      header(exercise.name, `#/group/${exercise.groupId}`),
      lastSection(state.previous, data.today),
      ...pendingEdits(data, state.date),
      editorSection(state, data.today, message),
      historySection(data.workouts, data.today));
  }

  await draw();
  return screen;
}
