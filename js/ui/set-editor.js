import { el } from './dom.js';
import { FIELDS, emptyRow } from '../sets.js';

const FIELD_INFO = {
  weight: { label: 'Peso in kg', unit: 'kg', mode: 'decimal' },
  reps: { label: 'Ripetizioni', unit: 'rip.', mode: 'numeric' },
  extra: { label: 'Zavorra in kg', unit: '+kg', mode: 'decimal' },
  seconds: { label: 'Secondi', unit: 'sec', mode: 'numeric' },
};

/** Le righe delle serie: una per serie, con i campi del tipo di esercizio. */
export function createSetEditor({ type, rows, onChange }) {
  let current = rows.map((row) => ({ ...row }));
  const list = el('ol', { class: 'sets' });
  const snapshot = () => current.map((row) => ({ ...row }));

  function cell(row, field) {
    const { label, unit, mode } = FIELD_INFO[field];
    const input = el('input', { type: 'text', name: field, inputmode: mode, 'aria-label': label, autocomplete: 'off' });
    input.value = row[field];
    // Toccando un campo il numero è già selezionato: basta digitare quello nuovo.
    input.addEventListener('focus', () => input.select());
    input.addEventListener('input', () => {
      row[field] = input.value;
      input.removeAttribute('aria-invalid');
      onChange(snapshot());
    });
    return el('label', { class: 'cell' }, input, el('span', { class: 'unit' }, unit));
  }

  function change(update) {
    update();
    draw();
    onChange(snapshot());
  }

  function draw() {
    list.replaceChildren(...current.map((row, index) => el('li', { class: 'set-row' },
      el('span', { class: 'number' }, String(index + 1)),
      FIELDS[type].map((field) => cell(row, field)),
      el('button', {
        type: 'button', class: 'more', 'data-action': 'remove-set', 'aria-label': `Togli la serie ${index + 1}`,
        onclick: () => change(() => current.splice(index, 1)),
      }, '✕'))));
  }

  draw();
  const add = el('button', {
    type: 'button', class: 'wide', 'data-action': 'add-set',
    onclick: () => change(() => current.push({ ...(current.at(-1) ?? emptyRow()) })),
  }, '+ Aggiungi serie');

  return {
    element: el('div', {}, list, add),
    rows: snapshot,
    showErrors(errors) {
      for (const { index, field } of errors) {
        list.children[index]?.querySelector(`input[name="${field}"]`)?.setAttribute('aria-invalid', 'true');
      }
    },
  };
}
