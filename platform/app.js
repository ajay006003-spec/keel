const $ = (s) => document.querySelector(s);
let key = location.hash.slice(1),
  data,
  limit = 10;
history.replaceState(null, '', '/');
function node(tag, text) {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
}
function logout() {
  key = '';
  data = null;
  $('#board').hidden = $('#exit').hidden = true;
  $('#login').hidden = false;
  $('tbody').replaceChildren();
  $('#stats').replaceChildren();
  $('#project').replaceChildren();
  $('#plan').textContent = $('#status').textContent = $('#filter').value = '';
  $('#workspace').textContent = 'Team console';
}
function draw() {
  const runs = data.runs.filter((r) => !$('#project').value || r.project === $('#project').value);
  const passed = runs.filter((r) => !r.blockers).length;
  $('#stats').replaceChildren(
    ...[
      ['Releases', runs.length],
      ['Pass rate', runs.length ? Math.round((100 * passed) / runs.length) + '%' : '—'],
      ['Blocked', runs.length - passed],
      ['Signed', runs.filter((r) => r.signed).length],
    ].map(([title, value]) => {
      const box = node('div', title);
      box.append(node('strong', value));
      return box;
    }),
  );
  const list = runs.filter(
    (r) => !$('#filter').value || $('#filter').value === (r.blockers ? 'Blocked' : 'Passed'),
  );
  $('tbody').replaceChildren(
    ...list.slice(0, limit).map((r) => {
      const tr = node('tr', ''),
        badge = node('em', r.blockers ? '●  Blocked' : '●  Passed');
      if (r.blockers) badge.className = 'blocked';
      for (const item of [
        r.project,
        r.release,
        badge,
        r.files,
        r.blockers,
        r.reviews,
        r.signed ? 'Yes' : 'No',
        new Date(r.created).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }),
      ]) {
        const cell = node('td', '');
        cell.append(item);
        tr.append(cell);
      }
      return tr;
    }),
  );
  $('#count').textContent = list.length
    ? Math.min(limit, list.length) + ' of ' + list.length + ' releases'
    : runs.length
      ? 'No matching releases'
      : 'Upload a release report to see your first check.';
  $('#more').hidden = list.length <= limit;
}
async function refresh() {
  const requested = key;
  try {
    const r = await fetch('/api/releases', {
      headers: { authorization: 'Bearer ' + key },
      redirect: 'error',
    });
    if (!r.ok) throw Error();
    const body = await r.json();
    if (requested !== key) return;
    data = body;
    $('#login').hidden = true;
    $('#board').hidden = $('#exit').hidden = false;
    $('#workspace').textContent = data.name;
    $('#plan').textContent = data.plan;
    $('#status').textContent = data.demo ? 'Demo workspace · All releases are examples.' : '';
    const project = $('#project'),
      prev = project.value;
    project.replaceChildren(
      new Option('All projects', ''),
      ...Array.from(new Set(data.runs.map((r) => r.project)))
        .sort()
        .map((p) => new Option(p, p)),
    );
    project.value = prev;
    limit = 10;
    draw();
  } catch {
    if (requested === key) {
      logout();
      $('#status').textContent = 'Could not load releases. Check your viewer token and connection.';
    }
  }
}
$('#login').onsubmit = (e) => {
  e.preventDefault();
  key = $('#token').value.trim();
  $('#token').value = '';
  refresh();
};
$('#exit').onclick = logout;
$('#refresh').onclick = refresh;
$('#project').onchange = $('#filter').onchange = () => {
  limit = 10;
  draw();
};
$('#more').onclick = () => {
  limit += 20;
  draw();
};
if (key) refresh();
