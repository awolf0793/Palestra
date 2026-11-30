import { el, header, confirmAction, attempt } from './dom.js';
import { buildBackup, backupFilename, parseBackup, summarize, shareFile } from '../backup.js';
import { formatDay, todayISO } from '../format.js';

const count = (number, one, many) => `${number} ${number === 1 ? one : many}`;

export async function renderBackup(ctx) {
  const screen = el('section', { class: 'screen' });
  const day = (timestamp) => formatDay(todayISO(new Date(timestamp)), ctx.today());
  let prepared;
  let sharing = false;

  // Il file è pronto prima del tocco: iOS rifiuta la condivisione se nel frattempo si aspetta il database.
  async function prepare() {
    const now = new Date();
    const backup = buildBackup(await ctx.store.exportData(), now);
    const file = new File([JSON.stringify(backup)], backupFilename(now), { type: 'application/json' });
    prepared = { file, exportedAt: backup.exportedAt };
  }

  function exportData() {
    if (sharing) return;
    sharing = true;
    const { file, exportedAt } = prepared;
    const shared = shareFile(file, ctx.fileShare);
    attempt(async () => {
      const outcome = await shared;
      if (outcome === 'cancelled') return;
      // Di un file scaricato non si sa se sia stato davvero salvato: lo conferma l'utente.
      if (outcome === 'downloaded' && !(await confirmAction({
        message: 'File di backup scaricato. Lo hai salvato in un posto sicuro?', confirmLabel: 'Sì, salvato', tone: 'primary',
      }))) {
        await draw('Data del backup non aggiornata.');
        return;
      }
      await ctx.store.setMeta('lastBackupAt', exportedAt);
      await draw('Backup esportato.');
    }).finally(() => { sharing = false; });
  }

  async function importFile(input) {
    const [file] = input.files;
    input.value = ''; // così si può riscegliere lo stesso file
    if (!file) return;
    const parsed = parseBackup(await file.text());
    if (!parsed.ok) {
      await draw(parsed.error);
      return;
    }
    const { exportedAt, exercises, workouts } = summarize(parsed.backup);
    const message = `Backup del ${day(exportedAt)} · ${count(exercises, 'esercizio', 'esercizi')} · `
      + `${count(workouts, 'registrazione', 'registrazioni')}. Sostituirà tutti i dati presenti.`;
    if (!(await confirmAction({ message, confirmLabel: 'Sostituisci' }))) return;
    try {
      await ctx.store.importData(parsed.backup);
    } catch (error) {
      console.error(error);
      await draw('Importazione non riuscita. I dati non sono cambiati.');
      return;
    }
    await prepare();
    await draw('Dati importati.');
  }

  async function draw(message = '') {
    const lastBackupAt = await ctx.store.getMeta('lastBackupAt');
    const input = el('input', { type: 'file', accept: '.json,application/json' });
    input.addEventListener('change', () => attempt(() => importFile(input)));
    screen.replaceChildren(
      header('Backup', '#/'),
      el('p', { class: 'last-backup' }, `Ultimo backup: ${lastBackupAt ? day(lastBackupAt) : 'mai'}`),
      el('button', { type: 'button', class: 'wide primary', 'data-action': 'export', onclick: exportData }, 'Esporta dati'),
      el('label', { class: 'file-button' }, 'Importa da file', input),
      el('p', { role: 'status' }, message),
      el('p', { class: 'empty' }, 'Conserva il file fuori dal telefono o su iCloud.'));
  }

  await prepare();
  await draw();
  return screen;
}
