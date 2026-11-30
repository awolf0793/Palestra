import { TYPES } from '../sets.js';

/** Crea un elemento. Il testo passa sempre come nodo di testo, mai come HTML. */
export function el(tag, attrs = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (value === true) element.setAttribute(name, '');
    else if (value !== false && value !== null && value !== undefined) element.setAttribute(name, value);
  }
  element.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

export function header(title, backHash) {
  return el('header', {},
    backHash && el('a', { class: 'back', href: backHash, 'aria-label': 'Indietro' }, '‹'),
    el('h1', {}, title));
}

/** Apre un dialogo; `build(done)` ne crea il contenuto e `done(valore)` lo chiude. */
function openDialog(build) {
  return new Promise((resolve) => {
    const dialog = el('dialog');
    let result = null;
    dialog.append(...build((value) => { result = value; dialog.close(); }));
    dialog.addEventListener('close', () => { dialog.remove(); resolve(result); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

const cancelButton = (done) => el('button', { type: 'button', 'data-action': 'cancel', onclick: () => done(null) }, 'Annulla');

/** Dialogo con un modulo: Invio e il pulsante principale restituiscono `read()`. */
function formDialog({ title, fields, confirmLabel, read }) {
  return openDialog((done) => [el('form', {
    onsubmit: (event) => { event.preventDefault(); done(read(event.target)); },
  },
  el('h2', {}, title),
  fields,
  el('div', { class: 'dialog-actions' },
    cancelButton(done),
    el('button', { type: 'submit', class: 'primary', 'data-action': 'confirm' }, confirmLabel)))]);
}

export function askText({ title, value = '' }) {
  const input = el('input', { type: 'text', name: 'value', 'aria-label': title, autocomplete: 'off', autofocus: true });
  input.value = value;
  return formDialog({ title, fields: input, confirmLabel: 'Salva', read: () => input.value });
}

export function askExercise({ title, confirmLabel, name = '', type = 'weight', typeLocked = false }) {
  const input = el('input', { type: 'text', name: 'name', autocomplete: 'off', autofocus: true });
  input.value = name;
  const choices = Object.entries(TYPES).map(([value, label]) => el('label', { class: 'choice' },
    el('input', { type: 'radio', name: 'type', value, checked: value === type, disabled: typeLocked }),
    label));
  return formDialog({
    title,
    fields: [
      el('label', { class: 'field' }, 'Nome', input),
      el('fieldset', {}, el('legend', {}, 'Tipo'), choices,
        typeLocked && el('p', { class: 'empty' }, 'Il tipo non si può cambiare: ci sono già registrazioni.')),
    ],
    confirmLabel,
    // Un pulsante disattivato non compare in `value`: in quel caso il tipo resta quello di prima.
    read: (form) => ({ name: input.value, type: form.querySelector('input[name="type"]:checked')?.value ?? type }),
  });
}

export async function confirmAction({ message, confirmLabel, tone = 'danger' }) {
  return Boolean(await openDialog((done) => [
    el('p', {}, message),
    el('div', { class: 'dialog-actions' },
      cancelButton(done),
      el('button', { type: 'button', class: tone, 'data-action': 'confirm', onclick: () => done(true) }, confirmLabel)),
  ]));
}

export function chooseAction(title, actions) {
  return openDialog((done) => [
    el('h2', {}, title),
    el('div', { class: 'choices' },
      actions.map(({ id, label }) => el('button', { type: 'button', 'data-choice': id, onclick: () => done(id) }, label)),
      cancelButton(done)),
  ]);
}

export function showMessage(message) {
  return openDialog((done) => [
    el('p', { role: 'alert' }, message),
    el('div', { class: 'dialog-actions' },
      el('button', { type: 'button', class: 'primary', 'data-action': 'confirm', onclick: () => done(true) }, 'OK')),
  ]);
}

/** Esegue un'azione dell'utente e, se fallisce, lo dice. */
export async function attempt(work) {
  try {
    await work();
  } catch (error) {
    if (error.name !== 'ValidationError') console.error(error);
    await showMessage(error.name === 'ValidationError' ? error.message : 'Operazione non riuscita. Riprova.');
  }
}
