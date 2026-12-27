// The granted site permissions are the list of sites that are on. This keeps the rest in step.
const FILES = ['rules.js', 'content.js'];
let queue = Promise.resolve();

async function sync() {
  const { origins = [] } = await chrome.permissions.getAll();
  await chrome.storage.local.set({ sites: origins }); // open pages react to this
  await chrome.scripting.unregisterContentScripts();
  if (!origins.length) return;
  await chrome.scripting.registerContentScripts([{ id: 'calm', matches: origins, js: FILES, runAt: 'document_idle' }]);
  for (const tab of await chrome.tabs.query({ url: origins })) {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: FILES }).catch(() => {}); // error pages, web store
  }
}

const queueSync = () => { queue = queue.then(sync).catch(console.error); };

chrome.permissions.onAdded.addListener(queueSync);
chrome.permissions.onRemoved.addListener(queueSync);
chrome.runtime.onInstalled.addListener(queueSync);
chrome.runtime.onStartup.addListener(queueSync);
