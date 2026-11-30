import { el, header, askText, confirmAction, chooseAction, attempt } from './dom.js';
import { needsReminder } from '../backup.js';

export async function renderHome(ctx) {
  const groups = await ctx.store.listGroups();
  const [{ workouts }, lastBackupAt] = await Promise.all([ctx.store.exportData(), ctx.store.getMeta('lastBackupAt')]);
  const reminder = needsReminder({ workouts, lastBackupAt, now: new Date(`${ctx.today()}T12:00:00`) });

  const add = () => attempt(async () => {
    const name = await askText({ title: 'Nuovo gruppo' });
    if (name === null) return;
    await ctx.store.addGroup(name);
    await ctx.rerender();
  });

  const more = (group) => attempt(async () => {
    const choice = await chooseAction(group.name, [{ id: 'rename', label: 'Rinomina' }, { id: 'delete', label: 'Elimina' }]);
    if (choice === 'rename') {
      const name = await askText({ title: 'Rinomina gruppo', value: group.name });
      if (name === null) return;
      await ctx.store.renameGroup(group.id, name);
    } else if (choice === 'delete') {
      const count = (await ctx.store.listExercises(group.id)).length;
      const message = `Eliminare "${group.name}"? Verranno eliminati anche i suoi esercizi (${count}) e il loro storico.`;
      if (count > 0 && !(await confirmAction({ message, confirmLabel: 'Elimina' }))) return;
      await ctx.store.deleteGroup(group.id);
    } else return;
    await ctx.rerender();
  });

  return el('section', { class: 'screen' },
    header('Allenamenti'),
    reminder && el('a', { class: 'reminder', href: '#/backup' }, 'Hai registrazioni senza backup da più di 30 giorni.'),
    el('ul', { class: 'list' }, groups.map((group) => el('li', { class: 'row' },
      el('a', { href: `#/group/${group.id}` }, el('span', { class: 'name' }, group.name)),
      el('button', { type: 'button', class: 'more', 'data-action': 'more', 'aria-label': `Azioni per ${group.name}`, onclick: () => more(group) }, '⋯')))),
    el('button', { type: 'button', class: 'wide', 'data-action': 'add-group', onclick: add }, '+ Aggiungi gruppo'),
    el('a', { class: 'nav-link', href: '#/backup' }, 'Backup ›'));
}
