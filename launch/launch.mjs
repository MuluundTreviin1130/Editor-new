const dialog = document.querySelector('#account');
const form = document.querySelector('#account-form');
const status = document.querySelector('#form-status');
const submit = document.querySelector('#submit');
const toggle = document.querySelector('#switch');
let setup = false;
let local = false;
const params = new URLSearchParams(location.search);
const afterLogin = params.get('next') === 'tour' ? '/editor-tour' : '/editor';

function setMode(register) {
  setup = register;
  status.textContent = '';
  document.querySelector('#account-title').textContent = register ? 'Konto einrichten' : 'Anmelden';
  submit.textContent = register ? (local ? 'Lokales Konto einrichten' : 'Bestätigungsmail senden') : 'Anmelden';
  toggle.textContent = register ? 'Zur Anmeldung' : 'Konto einrichten';
  form.elements.password.autocomplete = register ? 'new-password' : 'current-password';
  form.elements.password.minLength = register ? 15 : 1;
  document.querySelector('#repeat').hidden = !register;
  form.elements.repeat.required = register;
}

document.querySelector('.login').onclick = () => dialog.showModal();
document.querySelector('#close').onclick = () => dialog.close();
toggle.onclick = () => setMode(!setup);

async function auth(action, values = {}) {
  const response = await fetch('/account/' + action, {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(values),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.message);
  return result;
}

form.onsubmit = async event => {
  event.preventDefault();
  const {email, password, repeat} = Object.fromEntries(new FormData(form));
  if (setup && password !== repeat) {
    status.textContent = 'Die Passwörter müssen übereinstimmen.';
    return;
  }
  submit.disabled = toggle.disabled = true;
  try {
    const result = await auth(setup ? 'register' : 'login', {email, password});
    if (result.signedIn) {
      location.assign(afterLogin);
      return;
    }
    setMode(false);
    form.elements.password.value = form.elements.repeat.value = '';
    status.textContent = result.message;
  } catch (error) {
    status.textContent = error.message || 'Bitte versuche es erneut.';
  } finally {
    submit.disabled = toggle.disabled = false;
  }
};

document.querySelector('.logout').onclick = async () => {
  await auth('logout');
  location.assign('/');
};

const demo = [
  [document.querySelector('#demo-paper'), document.querySelector('#demo-manuscript')],
  [document.querySelector('#demo-tex'), document.querySelector('#demo-source')],
];
for (const [button] of demo) {
  button.onclick = () => {
    for (const [tab, panel] of demo) {
      panel.hidden = tab !== button;
      tab.setAttribute('aria-pressed', String(tab === button));
    }
  };
}
const correction = document.querySelector('#demo-correct');
correction.onclick = () => {
  const corrected = correction.textContent === 'is';
  correction.textContent = corrected ? 'are' : 'is';
  correction.dataset.corrected = String(corrected);
  correction.setAttribute('aria-label', corrected ? 'Grammatikvorschlag zurücknehmen' : 'Grammatikvorschlag übernehmen: are');
  document.querySelector('#demo-verb').textContent = correction.textContent;
  document.querySelector('#demo-feedback').textContent = corrected
    ? '„Are“ passt zum Plural. Die Korrektur steht auch im LaTeX-Quelltext.'
    : 'Klick auf „is“, um die Korrektur zu übernehmen.';
};

try {
  const response = await fetch('/account/status');
  const account = await response.json();
  const {signedIn} = account;
  local = account.local === true;
  if (local) document.querySelector('.login').textContent = 'Lokal anmelden';
  if (signedIn) {
    document.querySelector('.login').hidden = true;
    document.querySelectorAll('.signed-in').forEach(element => { element.hidden = false; });
  } else if (params.has('login')) {
    dialog.showModal();
    history.replaceState(null, '', '/');
  }
} catch {
  if (params.has('login')) dialog.showModal();
}
