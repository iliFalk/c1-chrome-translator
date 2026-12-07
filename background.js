// The command runs here, not in the popup: a popup cannot be opened once the
// keyboard focus has moved, and reading the selection needs a context that
// outlives the click. So the shortcut takes the selection, hands it to storage,
// and only then opens the popup, which finds it waiting.
//
// activeTab is what makes the read possible: the command itself grants it, so
// the extension holds no standing permission on any page.

const PENDING = 'pendingSelection'

async function readSelection(tabId) {
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => String(window.getSelection() || '')
    })
    return result && typeof result.result === 'string' ? result.result : ''
  } catch (error) {
    // A chrome:// page, the web store, or a tab that forbids scripts.
    return ''
  }
}

async function onCommand(command) {
  if (command !== 'translate-selection') return

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab || tab.id === undefined) return

  const text = await readSelection(tab.id)
  await chrome.storage.local.set({ [PENDING]: { text, ts: Date.now() } })

  try {
    await chrome.action.openPopup()
    await chrome.action.setBadgeText({ text: '' })
  } catch (error) {
    // Chrome older than 127 cannot open a popup from a command. The selection
    // is already stored, so a badge asks for the one click that finishes it.
    await chrome.action.setBadgeBackgroundColor({ color: '#0762B4' })
    await chrome.action.setBadgeText({ text: '•' })
  }
}

chrome.commands.onCommand.addListener(onCommand)

chrome.action.onClicked.addListener(async () => {
  await chrome.action.setBadgeText({ text: '' })
})
