// Render server decisions. Never grant permission in the browser.
const el = (id) => document.getElementById(id);
let csrf, view;
async function api(op, params = {}) {
  const response = await fetch('/api', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      op,
      csrf,
      ...params,
    }),
  });
  const data = await response.json();
  if (data.error) throw Error(data.error);
  return data;
}
const bin = (encoded) =>
  Uint8Array.from(atob(encoded.replaceAll('-', '+').replaceAll('_', '/')), (item) =>
    item.charCodeAt(0),
  );
const enc = (item) =>
  btoa(String.fromCharCode(...new Uint8Array(item)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
async function pass(options) {
  const create = options.kind === 'create';
  const common = {
    challenge: bin(options.challenge),
    timeout: 55000,
  };
  const credential = create
    ? await navigator.credentials.create({
        publicKey: {
          ...common,
          rp: {
            id: 'localhost',
            name: 'Urithi local demo',
          },
          user: {
            id: bin(options.handle),
            name: options.label,
            displayName: options.label,
          },
          pubKeyCredParams: [
            {
              type: 'public-key',
              alg: -7,
            },
          ],
          authenticatorSelection: {
            userVerification: 'required',
          },
          attestation: 'none',
        },
      })
    : await navigator.credentials.get({
        publicKey: {
          ...common,
          rpId: 'localhost',
          allowCredentials: [
            {
              id: bin(options.id),
              type: 'public-key',
            },
          ],
          userVerification: 'required',
        },
      });
  const response = credential.response;
  return api('finish', {
    challenge: options.challenge,
    proof: {
      id: credential.id,
      client: enc(response.clientDataJSON),
      auth: enc(create ? response.getAuthenticatorData() : response.authenticatorData),
      ...(create
        ? {
            pub: enc(response.getPublicKey()),
          }
        : {
            sig: enc(response.signature),
          }),
    },
  });
}
const money = (amount) => 'KSh ' + amount.toLocaleString('en-US');
const labels = {
  Countersign: 'Countersign payout',
  Recommend: 'Recommend payout',
  Consent: 'Consent to plan',
  Object: 'Raise an objection',
  'Preview dispatch': 'Preview messages',
};

function button(action, style = '') {
  if (['Object', 'Place hold'].includes(action)) style = 'danger';
  return `<button class="${style}" data-action="${action}">${labels[action] || action}</button>`;
}

function line(label, value) {
  return `<div class="line"><span>${label}</span><b>${value}</b></div>`;
}

function showRoster() {
  const mode = el('mode')?.value || view.mode;
  el('route').textContent =
    mode === 'grace' ? 'Grace receives the adult shares' : 'Three payments';
  el('roster').innerHTML = view.allocation.roster
    .map((person) => {
      const role = person.id === 'g' ? 'Member' : person.name;
      const status = view.signed.includes(role) ? 'Signed' : 'Pending';
      const route = mode === 'grace' ? 'Via Grace' : 'Direct';
      const detail = person.id === 'n' ? 'Protected · No transfer' : route + ' · ' + status;
      return `<div class="person">
      <div>${person.name}<small>${person.role}</small></div>
      <div>${money(person.cents / 100)}<small>${detail}</small></div>
    </div>`;
    })
    .join('');
}

function nextStep(state) {
  const waiting = ['Wanjiru', 'Daniel'].filter((name) => !state.signed.includes(name));
  const hints = {
    Draft: 'Grace can nominate herself or split the adult shares. Peter’s share stays protected.',
    'Family review': 'Waiting for ' + waiting.join(' and ') + ' to review the plan.',
    Signed: 'The reviewer can now check the signed sample document.',
    Checked: 'The reviewer can recommend this plan to the supervisor.',
    Recommended: 'Check the family’s decision and Peter’s protected share before countersigning.',
    Authorized: 'The supervisor can now simulate the adult payments. No money will move.',
    Held: 'The supervisor must reopen the plan for everyone to sign again.',
    Settled: 'The simulated payments balance. Peter’s share remains protected.',
  };
  const selector = `<label>Adult payment plan
    <select id="mode">
      <option value="grace">Nominate Grace · KSh 13,950</option>
      <option value="split">Split between three adults</option>
    </select></label>`;
  const controls = state.actions.map((action, index) => button(action, index ? '' : 'primary'));
  if (state.role === 'Auditor') controls.push(button('Export signed record', 'primary'));
  if (state.role === 'Supervisor' && state.phase === 'Settled' && state.opted) {
    controls.push(button('Preview dispatch'));
  }
  return `<section><h2>Next step</h2><p>${hints[state.phase]}</p>
    ${state.actions.includes('Submit family plan') ? selector : ''}
    <div class="actions">${controls.join('')}</div></section>`;
}

function checks(state) {
  const names = state.signed.map((role) => (role === 'Member' ? 'Grace' : role));
  const queued = state.jobs.filter((job) => job.status === 'Queued').length;
  return `<section><h2>Case checks</h2>
    ${line('Sample document', state.checked ? 'Verified' : 'Pending')}
    ${line('Signed by', names.join(', ') || 'Awaiting consent')}
    ${line('Updates', state.opted ? 'Opted in' : 'Off')}
    ${line('Queued locally', queued)}
    ${line('Passkey', state.passkey ? 'Required' : 'Optional')}
    ${state.passkey ? '' : button('Enroll passkey')}</section>`;
}

function settlement(state) {
  if (!state.ledger) return '';
  const rows = state.ledger.map((leg) => {
    const recipient = state.allocation.roster.find((person) => person.id === leg.to);
    const net = leg.entries.reduce((sum, amount) => sum + amount, 0);
    return line(
      recipient.name + ' · ' + leg.receipt,
      money(leg.amount) + ' · ' + net + ' net cents',
    );
  });
  return '<section><h2>Simulated payments</h2>' + rows.join('') + '</section>';
}

function render(state) {
  view = state;
  el('login').hidden = true;
  const status = state.phase === 'Held' ? 'pill danger' : 'pill';
  const history = state.trail.map((event) => line(event.action, event.role));
  el('app').innerHTML = `
    <div class="row title">
      <div><small>${state.tenant} / ${state.role} / ${state.id}</small><h1>Family settlement</h1></div>
      <div class="actions">${button('Refresh')}${button('Switch account')}</div>
    </div>
    <div class="grid">
      <div>
        <section class="hero">
          <div class="row">Josephat Kamau Mwangi<span class="${status}">${state.phase}</span></div>
          <div class="amount">KSh 18,450</div>
          <div class="bar"></div>
          <div class="row breakdown">
            <span class="accent">Adult shares · KSh 13,950</span><span>Protected · KSh 4,500</span>
          </div>
        </section>
        <section>
          <h2>Family shares</h2><p id="route"></p><div id="roster"></div>
          <small>Plan ${state.revision} · Record ${state.version}</small>
        </section>
        ${settlement(state)}
      </div>
      <div>
        ${nextStep(state)}
        ${checks(state)}
        <section><h2>Signed history</h2>${history.join('')}
          <details><summary>Chain digest</summary><code>${state.head}</code></details>
        </section>
      </div>
    </div>`;
  if (el('mode')) {
    el('mode').value = state.mode;
    el('mode').onchange = showRoster;
  }
  showRoster();
}
async function run(fn) {
  el('error').textContent = '';
  try {
    await fn();
  } catch (event) {
    el('error').textContent = event.message;
    window.scrollTo(0, 0);
  }
}
document.querySelector('form').onsubmit = (event) => {
  event.preventDefault();
  run(async () => {
    let session = await api('login', {
      code: el('code').value.trim(),
    });
    el('code').value = '';
    if (session.kind) session = await pass(session);
    csrf = session.csrf;
    render(session);
  });
};
document.onclick = (event) => {
  const action = event.target.dataset.action;
  if (!action) return;
  run(async () => {
    if (action === 'Switch account') {
      await api('logout');
      location.reload();
      return;
    }
    if (action === 'Refresh') return render(await api('read'));
    if (action === 'Enroll passkey') {
      await pass(await api('enroll'));
      location.reload();
      return;
    }
    if (action === 'Preview dispatch') return previewMessages();
    if (action === 'Export signed record') return exportRecord();
    render(
      await api('act', {
        action: action,
        version: view.version,
        request: crypto.randomUUID(),
        mode: action === 'Submit family plan' ? el('mode').value : null,
      }),
    );
  });
};

async function previewMessages() {
  const packets = await api('packets');
  const dialog = document.createElement('dialog');
  const body = document.createElement('pre');
  body.textContent =
    packets.map((packet) => packet.channel + '  /  Preview only\n' + packet.body).join('\n\n') ||
    'No queued items';
  const close = document.createElement('button');
  close.textContent = 'Close';
  close.onclick = () => dialog.close();
  const print = document.createElement('button');
  print.textContent = 'Print preview';
  print.onclick = () => window.print();
  dialog.append(body, close, print);
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
}

async function exportRecord() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(await api('export'), null, 2)], {
      type: 'application/json',
    }),
  );
  link.download = 'training.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
