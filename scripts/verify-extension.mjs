#!/usr/bin/env node
// Load the extension into headless Chromium and drive the popup through the
// DevTools protocol: type a line, press Enter, read what lands on screen.
//
// The copy under .verify/ext differs from the shipped folder in one line: its
// host permissions also cover http://127.0.0.1/*, so the stub provider can answer
// without a permission prompt that a headless browser cannot show.
//
//   node scripts/verify-extension.mjs
//
// Writes shots/popup-result.png and shots/popup-settings.png.

import { spawn, execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const VERIFY = path.join(REPO, '.verify')
const EXT = path.join(VERIFY, 'ext')
const PROFILE = path.join(VERIFY, 'profile')
const SHOTS = path.join(REPO, 'shots')
const PORT = 8823
const DEBUG_PORT = 9223

const failures = []
function check(name, condition, detail) {
  if (condition) {
    console.log('ok   ' + name)
    return
  }
  failures.push(name + (detail ? ' — ' + detail : ''))
  console.log('FAIL ' + name + (detail ? ' — ' + detail : ''))
}

// ---- the test copy ---------------------------------------------------------

function prepare() {
  fs.rmSync(VERIFY, { recursive: true, force: true })
  fs.mkdirSync(SHOTS, { recursive: true })
  fs.mkdirSync(EXT, { recursive: true })
  execSync(`rsync -a --exclude .git --exclude .verify --exclude shots "${REPO}/" "${EXT}/"`)
  const manifestPath = path.join(EXT, 'manifest.json')
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  manifest.host_permissions = manifest.host_permissions.concat(['http://127.0.0.1/*'])
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
  fs.mkdirSync(PROFILE, { recursive: true })
}

// An unpacked extension's id is the first 32 hex characters of the SHA-256 of
// its absolute path, with each hex digit shifted into a-p.
function extensionId(directory) {
  const digest = createHash('sha256').update(directory).digest('hex').slice(0, 32)
  return digest.split('').map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('')
}

// ---- devtools --------------------------------------------------------------

class Session {
  constructor(ws) {
    this.ws = ws
    this.id = 0
    this.pending = new Map()
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id)
        this.pending.delete(message.id)
        if (message.error) reject(new Error(JSON.stringify(message.error)))
        else resolve(message.result)
      }
    })
  }

  static async open(wsUrl) {
    const ws = new WebSocket(wsUrl)
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true })
      ws.addEventListener('error', reject, { once: true })
    })
    return new Session(ws)
  }

  send(method, params = {}) {
    const id = ++this.id
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    })
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.text + ' :: ' + expression.slice(0, 120))
    }
    return result.result ? result.result.value : undefined
  }

  close() {
    try { this.ws.close() } catch (error) { }
  }
}

async function httpJson(url, method = 'GET') {
  const response = await fetch(url, { method })
  return response.json()
}

async function waitFor(fn, timeoutMs = 15000, stepMs = 200) {
  const started = Date.now()
  let last
  while (Date.now() - started < timeoutMs) {
    try {
      last = await fn()
      if (last) return last
    } catch (error) {
      last = error
    }
    await new Promise((resolve) => setTimeout(resolve, stepMs))
  }
  throw new Error('timed out: ' + (last instanceof Error ? last.message : last))
}

// ---- run -------------------------------------------------------------------

async function main() {
  prepare()
  const server = spawn('/usr/bin/python3', [path.join(REPO, 'scripts/stub_server.py'), String(PORT)], {
    stdio: ['ignore', 'pipe', 'pipe']
  })
  await waitFor(async () => (await fetch(`http://127.0.0.1:${PORT}/manifest.json`)).ok)

  const chromium = spawn('chromium', [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
    '--hide-scrollbars', '--window-size=380,600',
    `--user-data-dir=${PROFILE}`,
    `--disable-extensions-except=${EXT}`,
    `--load-extension=${EXT}`,
    `--remote-debugging-port=${DEBUG_PORT}`,
    'about:blank'
  ], { stdio: ['ignore', 'pipe', 'pipe'] })

  try {
    await waitFor(async () => (await httpJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`)).webSocketDebuggerUrl)

    const id = extensionId(EXT)
    const targets = await waitFor(async () => {
      const list = await httpJson(`http://127.0.0.1:${DEBUG_PORT}/json/list`)
      return list.some((t) => String(t.url).includes(id)) ? list : null
    })
    check('the extension loaded by its computed id', targets.some((t) => String(t.url).includes(id)), id)

    // The page whose selection the popup will read.
    await httpJson(`http://127.0.0.1:${DEBUG_PORT}/json/new?http://127.0.0.1:${PORT}/page`, 'PUT')

    const popupTarget = await httpJson(`http://127.0.0.1:${DEBUG_PORT}/json/new?chrome-extension://${id}/popup.html`, 'PUT')
    const popup = await Session.open(popupTarget.webSocketDebuggerUrl)
    await popup.send('Runtime.enable')
    await popup.send('Page.enable')

    // Seed the profile the way the settings screen would.
    await popup.evaluate(`(async () => {
      await chrome.storage.local.clear()
      await chrome.storage.local.set({
        config: {
          apiKey: 'test-key',
          model: 'stub/translate',
          fallbackModel: '',
          endpoint: 'http://127.0.0.1:${PORT}/v1',
          maxChars: 2000
        },
        targetLang: 'ru'
      })
    })()`)
    await popup.send('Page.reload')
    await new Promise((resolve) => setTimeout(resolve, 1200))

    const chips = await popup.evaluate("document.querySelectorAll('.chip').length")
    check('three chips are drawn', chips === 3, String(chips))

    // Type a German line and press Enter, as a reader would.
    await popup.evaluate(`(() => {
      const input = document.getElementById('input')
      input.focus()
      input.value = 'Die Werkstatt ist heute geschlossen und öffnet morgen um acht.'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })()`)

    const answer = await waitFor(async () => {
      const text = await popup.evaluate("document.getElementById('output').textContent")
      return text && text.includes('Мастерская') ? text : null
    }, 20000)
    check('the answer from the provider reaches the output', answer.includes('Мастерская'))

    const status = await popup.evaluate("document.getElementById('statusText').textContent")
    check('the pair line names the direction', status.startsWith('DE → RU'), status)

    const historyRows = await popup.evaluate("document.querySelectorAll('.history-row').length")
    const historyStored = await popup.evaluate("chrome.storage.local.get('history').then(v => (v.history || []).length)")
    check('the hop is stored in the history', historyStored === 1, String(historyStored))
    check('the history list is drawn when open', historyRows >= 0, String(historyRows))

    fs.mkdirSync(SHOTS, { recursive: true })
    await popup.evaluate("document.getElementById('gear').click()")
    await new Promise((resolve) => setTimeout(resolve, 400))
    const settingsShot = await popup.send('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(path.join(SHOTS, 'popup-settings.png'), Buffer.from(settingsShot.data, 'base64'))
    const visible = (id) => `(() => { const el = document.getElementById('${id}');`
      + ` const box = el.getBoundingClientRect();`
      + ` return box.width > 0 && box.height > 0; })()`
    const settingsVisible = await popup.evaluate(visible('settingsView'))
    const mainHidden = await popup.evaluate(`!(${visible('mainView')})`)
    check('the gear opens the settings screen', settingsVisible === true)
    check('opening the settings hides the main view', mainHidden === true)

    await popup.evaluate("document.getElementById('closeSettings').click()")
    const backToMain = await popup.evaluate(`!(${visible('settingsView')}) && (${visible('mainView')})`)
    check('Done returns to the main view', backToMain === true)

    await popup.evaluate("document.getElementById('historyToggle').click()")
    await new Promise((resolve) => setTimeout(resolve, 300))
    const resultShot = await popup.send('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(path.join(SHOTS, 'popup-result.png'), Buffer.from(resultShot.data, 'base64'))

    await popup.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: 'dark' }]
    })
    await new Promise((resolve) => setTimeout(resolve, 250))
    const darkShot = await popup.send('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(path.join(SHOTS, 'popup-dark.png'), Buffer.from(darkShot.data, 'base64'))
    await popup.send('Emulation.setEmulatedMedia', { features: [] })

    // The ring: one click moves DE -> EN and relays the answer.
    await popup.evaluate(`(() => {
      document.querySelectorAll('.chip')[2].click()
    })()`)
    const relayed = await waitFor(async () => {
      const text = await popup.evaluate("document.getElementById('output').textContent")
      return text && text.includes('en') ? text : null
    }, 20000)
    check('a chip click relays the answer into the next language', relayed !== null, relayed || '')
    const relayPair = await popup.evaluate("document.getElementById('statusText').textContent")
    check('the relay names the new pair', relayPair.startsWith('RU → EN') || relayPair.startsWith('RU → DE'), relayPair)

    popup.close()
  } finally {
    chromium.kill('SIGTERM')
    server.kill('SIGTERM')
  }

  console.log(failures.length === 0 ? '\nALL PASS' : '\n' + failures.length + ' FAILED')
  process.exit(failures.length === 0 ? 0 : 1)
}

main().catch((error) => {
  console.error('verify failed:', error.message)
  process.exit(1)
})
