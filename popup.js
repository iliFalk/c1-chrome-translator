import * as Store from './lib/store.js'

const M = globalThis.L1Model

// ---- icons ---------------------------------------------------------------
// Inline SVG, one path per action: a popup cannot rely on the Nerd Font the
// omarchy bar uses.

const ICONS = {
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  grab: '<path d="M9 4h6a2 2 0 0 1 2 2v1"/><rect x="5" y="6" width="11" height="13" rx="2"/><path d="M18.5 12v5.5"/>',
  clear: '<path d="M6 6l12 12M18 6L6 18"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  swap: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  retry: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/>',
  eye: '<path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.6"/>',
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 6.7A9.7 9.7 0 0 1 12 6.5c6 0 9.5 5.5 9.5 5.5a17 17 0 0 1-3 3.4M6.4 8.1A17 17 0 0 0 2.5 12S6 17.5 12 17.5a9.4 9.4 0 0 0 3.3-.6"/>',
  pasteKey: '<rect x="6" y="4" width="12" height="16" rx="2"/><path d="M9 4h6v3H9z"/>',
  caret: '<path d="M7 10l5 5 5-5"/>'
}

function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"'
    + ' stroke-linecap="round" stroke-linejoin="round">' + ICONS[name] + '</svg>'
}

// ---- element handles -----------------------------------------------------

const el = (id) => document.getElementById(id)

const view = {
  card: el('card'),
  mark: el('mark'),
  chips: el('chips'),
  gear: el('gear'),
  main: el('mainView'),
  settings: el('settingsView'),
  input: el('input'),
  grab: el('grab'),
  clear: el('clear'),
  status: el('status'),
  statusText: el('statusText'),
  statusAction: el('statusAction'),
  outputRow: el('outputRow'),
  copy: el('copy'),
  output: el('output'),
  historyToggle: el('historyToggle'),
  history: el('history'),
  keyField: el('keyField'),
  keyNote: el('keyNote'),
  showKey: el('showKey'),
  pasteKey: el('pasteKey'),
  modelField: el('modelField'),
  fallbackField: el('fallbackField'),
  endpointField: el('endpointField'),
  limitField: el('limitField'),
  languageField: el('languageField'),
  languageCaret: el('languageCaret'),
  languagePicker: el('languagePicker'),
  problem: el('problem'),
  closeSettings: el('closeSettings')
}

// ---- state ---------------------------------------------------------------

const state = {
  config: null,
  target: 'ru',
  history: [],
  output: '',
  // The language the answer on screen is in: a chip click relays from it.
  chainTextLang: '',
  busy: false,
  failed: false,
  copied: false,
  settingsOpen: false,
  languageOpen: false,
  showKey: false,
  serial: 0
}

// ---- rendering -----------------------------------------------------------

function renderIcons() {
  view.gear.innerHTML = icon('gear')
  view.grab.innerHTML = icon('grab')
  view.clear.innerHTML = icon('clear')
  view.copy.innerHTML = icon('copy')
  view.pasteKey.innerHTML = icon('pasteKey')
  view.languageCaret.innerHTML = icon('caret')
  view.showKey.innerHTML = icon('eye')
  view.statusAction.innerHTML = icon('swap')
}

function renderChips() {
  const chips = M.languages()
  view.chips.textContent = ''
  chips.forEach((row) => {
    const button = document.createElement('button')
    button.className = 'chip'
    button.type = 'button'
    button.textContent = row.short
    button.setAttribute('aria-pressed', String(state.target === row.code))
    button.addEventListener('click', () => stepChain())
    view.chips.appendChild(button)
  })
}

function renderStatus() {
  const text = view.statusText.textContent
  view.status.hidden = text === ''
  view.status.classList.toggle('failed', state.failed)
  const showsAction = state.failed || state.output !== ''
  view.statusAction.hidden = !showsAction
  view.statusAction.innerHTML = icon(state.failed ? 'retry' : 'swap')
  view.statusAction.title = state.failed ? 'Repeat the request' : 'Translate the answer back'
  view.statusAction.setAttribute('aria-label', view.statusAction.title)
}

function setStatus(text) {
  view.statusText.textContent = text
  renderStatus()
}

function renderOutput() {
  view.output.textContent = state.output
  view.outputRow.hidden = state.output === ''
  renderStatus()
}

function renderHistory() {
  const open = !view.history.hidden
  view.history.textContent = ''
  if (!open) return
  state.history.forEach((entry) => {
    const row = document.createElement('div')
    row.className = 'history-row'
    const source = document.createElement('span')
    source.className = 'source'
    source.textContent = M.preview(entry.source, 44) + '  →  ' + M.preview(entry.translation, 44)
    const stamp = document.createElement('span')
    stamp.className = 'stamp'
    stamp.textContent = (entry.pair ? entry.pair.toUpperCase() + ' · ' : '') + M.stampLabel(entry.stamp)
    row.appendChild(source)
    row.appendChild(stamp)
    row.addEventListener('click', () => useHistoryEntry(entry))
    view.history.appendChild(row)
  })
  view.history.hidden = state.history.length === 0
}

function renderSettings() {
  view.main.hidden = state.settingsOpen
  view.settings.hidden = !state.settingsOpen
  if (!state.settingsOpen) return
  view.keyField.value = state.config.apiKey
  view.keyField.type = state.showKey ? 'text' : 'password'
  view.showKey.innerHTML = icon(state.showKey ? 'eyeOff' : 'eye')
  view.showKey.setAttribute('aria-pressed', String(state.showKey))
  view.modelField.value = state.config.model
  view.fallbackField.value = state.config.fallbackModel
  view.endpointField.value = state.config.endpoint
  view.limitField.value = String(state.config.maxChars)
  view.languageField.value = state.target
  const problem = state.config.apiKey === '' ? 'Key not set: translations will fail.' : ''
  view.problem.textContent = problem
  view.problem.hidden = problem === ''
  renderPicker()
}

function renderPicker() {
  view.languagePicker.hidden = !state.languageOpen
  if (!state.languageOpen) return
  view.languageCaret.innerHTML = icon('caret')
  const rows = M.findLanguages(view.languageField.value)
  view.languagePicker.textContent = ''
  rows.slice(0, 60).forEach((row) => {
    const line = document.createElement('button')
    line.className = 'picker-row'
    line.type = 'button'
    line.textContent = row.code.toUpperCase() + '  ·  ' + row.name
    line.setAttribute('aria-pressed', String(state.target === row.code))
    line.addEventListener('click', () => {
      state.languageOpen = false
      setTarget(row.code)
    })
    view.languagePicker.appendChild(line)
  })
}

// ---- actions -------------------------------------------------------------

function setInput(value) {
  state.inputText = String(value || '')
  view.input.value = state.inputText
  // New text on the line: the answer on screen belongs to the old one.
  state.chainTextLang = ''
  view.clear.hidden = state.inputText === ''
}

function setTarget(code) {
  state.target = code
  Store.setTarget(code)
  renderChips()
  renderPicker()
  if (view.input.value !== '') translate(view.input.value)
  else view.input.focus()
}

function resetView() {
  state.output = ''
  state.failed = false
  state.chainTextLang = ''
  setStatus('')
  renderOutput()
}

function translate(value) {
  const text = M.cleanText(value, state.config.maxChars)
  if (text === '') {
    state.failed = false
    setStatus('No text: select a line or type one')
    return
  }

  setInput(text)
  state.failed = false

  if (!M.isKnownLanguage(state.target)) {
    state.failed = true
    state.output = ''
    renderOutput()
    setStatus('Unknown language code: ' + state.target)
    return
  }

  if (String(state.config.apiKey) === '') {
    state.failed = true
    state.output = ''
    renderOutput()
    setStatus('No key: open the settings and paste one')
    return
  }

  const serial = ++state.serial
  const pair = M.resolvePair(text, state.target)
  state.busy = true
  setStatus(label(pair) + ' · translating…')

  M.send(state.config, text, pair, (result) => {
    if (serial !== state.serial) return
    state.busy = false
    state.failed = !result.ok
    if (!result.ok) {
      state.output = ''
      renderOutput()
      setStatus(result.error)
      return
    }
    state.output = result.text
    state.chainTextLang = pair.target
    remember(text, result.text, pair)
    renderOutput()
    setStatus(label(pair) + ' · ' + M.modelLabel(result.model)
      + (result.fallback ? ' · fallback' : '')
      + (result.truncated ? ' · truncated at 8000 characters' : ''))
  })
}

// A chip click steps the ring one language further than the panel is now, and
// relays the answer on: the previous translation becomes the next input.
function stepChain() {
  const carriesAnswer = state.output !== '' && view.input.value === state.inputText
  const text = carriesAnswer ? state.output : M.cleanText(view.input.value, state.config.maxChars)

  if (text === '') {
    const next = M.nextChip(state.target)
    state.target = next
    Store.setTarget(next)
    renderChips()
    view.input.focus()
    return
  }

  if (String(state.config.apiKey) === '') {
    state.failed = true
    state.output = ''
    renderOutput()
    setStatus('No key: open the settings and paste one')
    return
  }

  const source = carriesAnswer && state.chainTextLang !== ''
    ? state.chainTextLang
    : M.detectSource(text)
  let target = M.nextChip(state.target)
  for (let guard = 0; target === source && guard < 4; guard += 1) target = M.nextChip(target)

  const serial = ++state.serial
  const pair = { source: source, target: target }
  state.busy = true
  state.failed = false
  state.target = target
  Store.setTarget(target)
  renderChips()
  setStatus(label(pair) + ' · translating…')

  M.send(state.config, text, pair, (result) => {
    if (serial !== state.serial) return
    state.busy = false
    state.failed = !result.ok
    if (!result.ok) {
      if (!carriesAnswer) state.output = ''
      renderOutput()
      setStatus(label(pair) + ' failed · ' + result.error)
      return
    }
    state.output = result.text
    state.chainTextLang = target
    remember(text, result.text, pair)
    renderOutput()
    setStatus(label(pair) + ' · ' + M.modelLabel(result.model)
      + (result.fallback ? ' · fallback' : '')
      + (result.truncated ? ' · truncated at 8000 characters' : ''))
  })
}

function swapDirection() {
  if (state.inputText === '' || state.output === '') return
  const back = state.output
  const pair = M.resolvePair(state.inputText, state.target)
  state.target = pair.source
  Store.setTarget(state.target)
  renderChips()
  translate(back)
}

function retry() {
  if (state.inputText === '') return
  translate(state.inputText)
}

function label(pair) {
  return String(pair.source).toUpperCase() + ' → ' + String(pair.target).toUpperCase()
}

function remember(source, translation, pair) {
  const entry = M.makeEntry(source, translation, pair, Date.now())
  state.history = M.pushHistory(state.history, entry, M.HISTORY_LIMIT)
  Store.saveHistory(state.history)
  renderHistory()
}

function useHistoryEntry(entry) {
  setInput(entry.source)
  state.output = String(entry.translation || '')
  state.chainTextLang = String(entry.pair || '').split('-')[1] || ''
  state.failed = false
  setStatus(String(entry.pair || '').toUpperCase())
  renderOutput()
}

// A popup reads the selection through the tab it was opened on: activeTab is
// granted by the click or the command, so nothing here holds a standing
// permission on every page.
async function readSelection() {
  if (typeof chrome === 'undefined' || !chrome.scripting || !chrome.tabs) return ''
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (!tab || tab.id === undefined) return ''
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => String(window.getSelection() || '')
    })
    return result && typeof result.result === 'string' ? result.result : ''
  } catch (error) {
    return ''
  }
}

async function copyOutput() {
  if (state.output === '') return
  try {
    await navigator.clipboard.writeText(state.output)
    state.copied = true
    view.copy.innerHTML = icon('copy')
    view.copy.setAttribute('aria-pressed', 'true')
    setTimeout(() => view.copy.setAttribute('aria-pressed', 'false'), 1200)
  } catch (error) {
    setStatus('The browser refused the clipboard: select the text and copy it')
  }
}

// The endpoint may be any OpenAI-compatible host, so its origin is requested
// when it is saved: the manifest cannot name a host the user has not chosen.
async function ensureEndpointPermission() {
  if (typeof chrome === 'undefined' || !chrome.permissions) return true
  const origin = M.endpointOrigin(state.config)
  if (origin === '') return true
  const granted = await chrome.permissions.contains({ origins: [origin] })
  if (granted) return true
  const asked = await chrome.permissions.request({ origins: [origin] })
  if (!asked) {
    view.problem.textContent = 'Access to ' + origin + ' was not granted, so requests to it will fail.'
    view.problem.hidden = false
  }
  return asked
}

// ---- wiring --------------------------------------------------------------

function wire() {
  view.gear.addEventListener('click', () => {
    state.settingsOpen = !state.settingsOpen
    state.languageOpen = false
    renderSettings()
    if (state.settingsOpen) view.keyField.focus()
    else view.input.focus()
  })

  view.closeSettings.addEventListener('click', () => {
    state.settingsOpen = false
    renderSettings()
    view.input.focus()
  })

  view.input.addEventListener('input', () => {
    state.inputText = view.input.value
    view.clear.hidden = view.input.value === ''
  })

  view.input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      translate(view.input.value)
    }
  })

  view.clear.addEventListener('click', () => {
    setInput('')
    resetView()
    view.input.focus()
  })

  view.grab.addEventListener('click', async () => {
    const selection = await readSelection()
    if (selection !== '') translate(selection)
    else setStatus('Nothing selected on the page')
  })

  view.copy.addEventListener('click', copyOutput)

  view.statusAction.addEventListener('click', () => {
    if (state.failed) retry()
    else swapDirection()
  })

  view.historyToggle.addEventListener('click', () => {
    view.history.hidden = !view.history.hidden
    renderHistory()
  })

  view.showKey.addEventListener('click', () => {
    state.showKey = !state.showKey
    renderSettings()
  })

  view.pasteKey.addEventListener('click', async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim()
      if (text === '') return
      view.keyField.value = text
      await saveSettings({ apiKey: text })
      state.showKey = false
      renderSettings()
      view.keyNote.textContent = 'Key saved.'
    } catch (error) {
      view.keyNote.textContent = 'The browser refused the clipboard: paste with the keyboard.'
    }
  })

  const onEdit = async (field, key, convert) => {
    field.addEventListener('change', async () => {
      const raw = field.value.trim()
      const value = convert ? convert(raw) : raw
      if (value === null) {
        field.value = String(state.config[key])
        return
      }
      await saveSettings({ [key]: value })
      field.value = String(state.config[key])
    })
  }

  onEdit(view.modelField, 'model')
  onEdit(view.fallbackField, 'fallbackModel')
  onEdit(view.endpointField, 'endpoint')
  onEdit(view.limitField, 'maxChars', (raw) => {
    const value = parseInt(raw, 10)
    return value > 0 ? value : null
  })

  view.endpointField.addEventListener('change', ensureEndpointPermission)

  view.keyField.addEventListener('change', () => saveSettings({ apiKey: view.keyField.value.trim() }))

  view.languageField.addEventListener('input', renderPicker)
  view.languageField.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    const text = view.languageField.value.trim()
    if (M.isKnownLanguage(text)) {
      state.languageOpen = false
      setTarget(text.toLowerCase())
      return
    }
    const found = M.languageList().find((row) => row.name.toLowerCase() === text.toLowerCase())
    if (found) {
      state.languageOpen = false
      setTarget(found.code)
    }
  })

  view.languageCaret.addEventListener('click', () => {
    state.languageOpen = !state.languageOpen
    if (state.languageOpen) view.languageField.focus()
    renderPicker()
  })

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') window.close()
  })
}

async function saveSettings(patch) {
  state.config = await Store.saveConfig(patch)
  renderSettings()
  return state.config
}

// ---- boot ----------------------------------------------------------------

async function boot() {
  renderIcons()
  state.config = await Store.getConfig()
  state.target = await Store.getTarget()
  state.history = await Store.getHistory()
  state.inputText = ''

  renderChips()
  renderSettings()
  renderOutput()
  renderHistory()
  wire()

  const pending = await Store.takePending()
  const text = pending && pending.text
    ? String(pending.text)
    : await readSelection()

  if (text !== '') {
    translate(text)
    return
  }

  view.input.focus()
}

boot()
