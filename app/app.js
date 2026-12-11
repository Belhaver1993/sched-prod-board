import { fetchIncidents, ack } from './api.js';

const REFRESH_MS = 2000; // R4

const list = document.querySelector('[data-testid="incident-list"]');
const loader = document.querySelector('[data-testid="loader"]');
const empty = document.querySelector('[data-testid="empty"]');
const errorBox = document.getElementById('error');
const updated = document.getElementById('updated');

/** Rows we already drew, by incident id, so a refresh keeps their state (acked, in flight). */
const rows = new Map();
/** Incident ids acked on this board, with the ack time. */
const acked = new Map();
let loaded = false;

// R5: the viewer's own zone and the viewer's own date order (en-GB, de, fr… → day before month).
const timeFormat = new Intl.DateTimeFormat(navigator.languages?.[0] || navigator.language, {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
export function localTime(iso) {
  return timeFormat.format(new Date(iso));
}

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text != null) node.textContent = text;
  return node;
}

function markAcked(row, id) {
  row.querySelector('[data-testid="ack"]')?.remove();
  if (row.querySelector('[data-testid="acked"]')) return;
  const at = acked.get(id);
  const mark = el('span', { 'data-testid': 'acked', class: 'acked' }, 'Acked');
  if (at) mark.title = `acked ${localTime(at)}`;
  row.querySelector('.action').append(mark);
  row.classList.add('is-acked');
}

async function onAck(button, row, id) {
  button.disabled = true;
  button.textContent = 'Acking…';
  try {
    const reply = await ack(id); // R2
    acked.set(id, reply.ackedAt);
    markAcked(row, id);
  } catch (err) {
    button.disabled = false;
    button.textContent = 'Ack';
    showError(`Ack ${id} failed: ${err.message}`);
  }
}

function buildRow(i) {
  const row = el('li', { 'data-testid': 'incident-row', 'data-id': i.id, class: `row ${i.severity}` });
  row.append(
    el('span', { class: 'id' }, i.id),
    el('span', { class: 'sev' }, i.severity),
    el('span', { class: 'what' }, `${i.service} · ${i.region} · ${i.summary}`),
  );
  const time = el('time', { datetime: i.openedAt, title: i.openedAt }, localTime(i.openedAt));
  row.append(time);
  const action = el('span', { class: 'action' });
  const button = el('button', { type: 'button', 'data-testid': 'ack' }, 'Ack');
  button.addEventListener('click', () => onAck(button, row, i.id));
  action.append(button);
  row.append(action);
  if (acked.has(i.id)) markAcked(row, i.id);
  return row;
}

// R1: newest first, new incidents at the top; rows we already have keep their element and state.
function render(incidents) {
  const sorted = [...incidents].sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt));
  const seen = new Set();
  let before = list.firstElementChild;
  for (const i of sorted) {
    seen.add(i.id);
    let row = rows.get(i.id);
    if (!row) {
      row = buildRow(i);
      rows.set(i.id, row);
      if (loaded) row.classList.add('is-new');
    }
    if (row !== before) list.insertBefore(row, before);
    else before = before.nextElementSibling;
  }
  for (const [id, row] of rows) {
    if (!seen.has(id)) {
      row.remove();
      rows.delete(id);
    }
  }
  empty.hidden = sorted.length > 0;
}

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
}

async function refresh() {
  try {
    const page = await fetchIncidents();
    render(page.incidents);
    updated.textContent = `· updated ${new Date(page.updatedAt).toLocaleTimeString()}`;
    errorBox.hidden = true;
    if (!loaded) {
      loaded = true;
      loader.remove(); // R3: gone once incidents load
    }
  } catch (err) {
    showError(`Could not load incidents: ${err.message}`);
  } finally {
    setTimeout(refresh, REFRESH_MS); // R4: next refresh only after this one finished
  }
}

refresh();
