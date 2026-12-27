const $ = (id) => document.getElementById(id);
const KINDS = { popup: 'Pop-up', urgency: 'Hurry-up message', video: 'Video paused' };
let tab;
let pattern = null;
let lastList = '';

const say = (text) => { $('status').textContent = text; };

function render(items) {
  const key = JSON.stringify(items);
  if (key === lastList) return; // redrawing would move keyboard focus
  lastList = key;
  $('none').hidden = items.length > 0;
  $('list').replaceChildren(...items.map((item) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    const name = `${KINDS[item.kind]}: ${item.label}`;
    button.type = 'button';
    button.textContent = item.kind === 'video' ? 'Play again' : 'Show again';
    button.setAttribute('aria-label', `${button.textContent}: ${name}`);
    button.addEventListener('click', () => refresh({ type: 'show', id: item.id }));
    li.append(name, button);
    return li;
  }));
}

// A page without the content script simply has nothing hidden.
async function refresh(message = { type: 'list' }) {
  const items = await chrome.tabs.sendMessage(tab.id, message).catch(() => []);
  render(items || []);
}

async function showState() {
  $('toggle').checked = !!pattern && await chrome.permissions.contains({ origins: [pattern] });
}

$('toggle').addEventListener('change', async () => {
  const want = $('toggle').checked;
  try {
    // request() must be the first thing after the click, or Chrome refuses to ask.
    const ok = want
      ? await chrome.permissions.request({ origins: [pattern] })
      : await chrome.permissions.remove({ origins: [pattern] });
    say(ok ? (want ? 'On for this site.' : 'Off for this site.') : 'Nothing changed.');
  } catch {
    say('Chrome would not change this site.');
  }
  await showState();
});

$('off').addEventListener('click', async () => {
  try {
    await chrome.storage.local.set({ sites: [] }); // open pages restore at once
    const { origins = [] } = await chrome.permissions.getAll();
    if (origins.length) await chrome.permissions.remove({ origins });
    say('Everything is off.');
  } catch {
    say('Pages are restored, but Chrome kept site access. Remove it in the extension settings.');
  }
  await showState();
});

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  pattern = tab.url ? CalmRules.sitePattern(tab.url) : null;
  $('site').textContent = pattern ? new URL(tab.url).hostname : 'Calm mode cannot run on this page.';
  $('toggle').disabled = !pattern;
  await showState();
  await refresh();
  setInterval(refresh, 1000);
})();
