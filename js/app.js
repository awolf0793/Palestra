import { todayISO } from './format.js';
import { el } from './ui/dom.js';
import { renderHome } from './ui/home.js';
import { renderGroup } from './ui/group.js';
import { renderExercise } from './ui/exercise.js';
import { renderEditWorkout } from './ui/edit-workout.js';
import { renderBackup } from './ui/backup.js';

const ROUTES = [
  [/^#\/group\/([^/]+)$/, ([id]) => ({ name: 'group', id })],
  [/^#\/exercise\/([^/]+)$/, ([id]) => ({ name: 'exercise', id })],
  [/^#\/exercise\/([^/]+)\/edit\/([^/]+)$/, ([id, workoutId]) => ({ name: 'edit', id, workoutId })],
  [/^#\/backup$/, () => ({ name: 'backup' })],
];

export function parseRoute(hash) {
  for (const [pattern, build] of ROUTES) {
    const match = pattern.exec(hash);
    if (match) return build(match.slice(1));
  }
  return { name: 'home' };
}

const SCREENS = { home: renderHome, group: renderGroup, exercise: renderExercise, edit: renderEditWorkout, backup: renderBackup };

export function startApp({ root, store, today = () => todayISO(), fileShare }) {
  let latest = 0;
  let drawnDay = null;
  const ctx = { store, today, fileShare, rerender: draw, navigate };

  function navigate(hash) {
    if (location.hash === hash) draw();
    else location.hash = hash;
  }

  async function draw() {
    const mine = ++latest;
    const route = parseRoute(location.hash);
    const day = today();
    let screen;
    try {
      screen = await (SCREENS[route.name] ?? renderHome)(ctx, route);
    } catch (error) {
      if (mine !== latest) return;
      console.error(error);
      screen = el('p', { role: 'alert' }, "Qualcosa è andato storto. Chiudi e riapri l'app.");
    }
    if (mine !== latest) return; // superato da una navigazione successiva
    if (screen === null) {
      location.replace('#/');
      return;
    }
    drawnDay = day;
    root.replaceChildren(screen);
  }

  function onRoute() {
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    window.scrollTo(0, 0);
    draw();
  }

  // L'app può restare aperta per giorni: al ritorno "oggi" deve essere giusto.
  function onVisible() {
    if (document.visibilityState === 'visible' && today() !== drawnDay) draw();
  }

  window.addEventListener('hashchange', onRoute);
  document.addEventListener('visibilitychange', onVisible);
  draw();

  return {
    rerender: draw,
    stop() {
      latest += 1;
      window.removeEventListener('hashchange', onRoute);
      document.removeEventListener('visibilitychange', onVisible);
    },
  };
}
