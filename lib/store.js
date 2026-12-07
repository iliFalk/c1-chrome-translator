// The extension's own storage. chrome.storage.local, never sync: sync would put
// the provider key in Google's cloud. The key is not encrypted at rest — it lives
// in the profile like a cookie — so the settings screen says so.
//
// A plain localStorage fallback keeps the popup runnable outside the extension
// (scripts/preview.html) so its layout can be checked without loading Chrome.

const KEYS = {
  config: 'config',
  history: 'history',
  target: 'targetLang',
  pending: 'pendingSelection'
}

const hasChromeStorage = typeof chrome !== 'undefined'
  && chrome.storage
  && chrome.storage.local

function area() {
  return chrome.storage.local
}

async function readRaw(key) {
  if (hasChromeStorage) {
    const got = await area().get(key)
    return got ? got[key] : undefined
  }
  const raw = localStorage.getItem('l1:' + key)
  return raw === null ? undefined : JSON.parse(raw)
}

async function writeRaw(key, value) {
  if (hasChromeStorage) {
    const patch = {}
    patch[key] = value
    await area().set(patch)
    return
  }
  localStorage.setItem('l1:' + key, JSON.stringify(value))
}

async function removeRaw(key) {
  if (hasChromeStorage) {
    await area().remove(key)
    return
  }
  localStorage.removeItem('l1:' + key)
}

export async function getConfig() {
  return L1Model.parseConfig(await readRaw(KEYS.config) || {})
}

export async function saveConfig(patch) {
  const next = Object.assign({}, await getConfig(), patch)
  await writeRaw(KEYS.config, next)
  return L1Model.parseConfig(next)
}

export async function getHistory() {
  return L1Model.parseHistory(await readRaw(KEYS.history) || [])
}

export async function saveHistory(list) {
  await writeRaw(KEYS.history, L1Model.parseHistory(list))
}

export async function getTarget() {
  const stored = String(await readRaw(KEYS.target) || '')
  return L1Model.isKnownLanguage(stored) ? stored : 'ru'
}

export async function setTarget(code) {
  await writeRaw(KEYS.target, String(code || 'ru'))
}

// The command hands the selection in before the popup opens, so the popup does
// not race the browser for it.
export async function takePending() {
  const pending = await readRaw(KEYS.pending)
  if (pending) await removeRaw(KEYS.pending)
  return pending && typeof pending === 'object' ? pending : null
}

export async function putPending(value) {
  await writeRaw(KEYS.pending, value)
}
