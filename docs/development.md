# Development notes

The README is the page a stranger reads once. This file carries the rest.

## Files

| Path | Role |
|---|---|
| `manifest.json` | Manifest V3: popup action, one command, three permissions |
| `popup.html`, `popup.css` | The panel: header, input, pair line, answer, settings, history |
| `popup.js` | State, the ring, the request, rendering, settings |
| `background.js` | The command: reads the selection, stores it, opens the popup |
| `lib/model.js` | Language table, prompts, request body, reply parser, history helpers |
| `lib/store.js` | `chrome.storage.local` (never `sync`), with a `localStorage` fallback |
| `l1-icon.svg` | The mark, source of truth for every icon |
| `scripts/make-icons.py` | Renders the mark into the four sizes, in both inks |
| `scripts/test-model.js` | 77 assertions over `lib/model.js`, Node only |
| `scripts/verify-extension.mjs` | Loads the extension in headless Chromium and drives the popup |
| `scripts/stub_server.py` | Static server for the test page, plus a chat-completions stub |

## Layout

One column, 360 px wide, the same order as the omarchy panel: the mark and the
chips, the input row, the pair line, the answer, the footer. The settings screen
replaces the main section instead of opening above it.

- `[hidden] { display: none !important; }` is load-bearing: every section sets its
  own `display`, and a bare `hidden` attribute loses against it. The sections then
  stack on screen while their state says they are closed. The verifier checks the
  rendered box, not the attribute, for the same reason.
- A popup is sized by its content, up to 800 × 600. The settings screen is the
  tallest state and it scrolls; nothing here relies on a fixed height.

## The ring

The three chips are one control on a ring: the highlighted chip is the language in
force, and a click moves one step further — RU → DE → EN → RU — then translates
into that language.

- `Model.nextChip` owns the order and the wrap.
- Each click carries the previous answer as its input, so a run of clicks relays
  the line round the ring. `chainTextLang` records the language the answer is in;
  typing a new line clears it.
- A hop into the language the text already has is skipped: the provider would
  answer with the same text.
- `serial` is bumped by every run; a reply whose serial is stale is dropped. That
  is how a new click cancels the request in flight.
- Every hop is one history entry, so an intermediate step stays one click away.

## The selection

`activeTab`, never a host permission the user did not ask for.

1. The command (`Ctrl+Shift+Y`) runs in the service worker: it reads the selection
   with `chrome.scripting.executeScript`, stores it under `pendingSelection`, then
   calls `chrome.action.openPopup` (Chrome 127+).
2. On an older Chrome that call throws; the badge then shows a dot and the stored
   selection waits for the click that opens the popup.
3. The popup consumes `pendingSelection` on boot, or reads the selection itself
   when it was opened by a click. Either way one read per invocation, and no
   content script at page load.

## Model order

The plugin's rules, ported unchanged. `model` answers first; `fallbackModel`
answers when the first refuses or returns empty text; a short input on a
translation-only model goes to the instruct model first, because only that one can
add the German article. Thinking is off in every request:
`chat_template_kwargs: {enable_thinking: false}`.

## Storage

`chrome.storage.local` holds `config`, `history`, `targetLang`, `pendingSelection`.

- Never `sync`: it would upload the provider key to Google's cloud.
- The key is plaintext in the profile. The settings screen says so. There is no
  equivalent of the plugin's 0600 file: the extension cannot do better, and a
  password prompt per use would defeat the shortcut.

## Verification

```sh
npm test                      # the model, in Node
node scripts/verify-extension.mjs
```

The verifier copies the folder to `.verify/ext`, adds `http://127.0.0.1/*` to that
copy's host permissions so the stub provider can answer without a permission
prompt, launches headless Chromium with `--load-extension`, computes the unpacked
id from the path (`sha256` of the absolute path, first 32 hex digits mapped to
a–p), and drives the popup over the DevTools protocol: seed the config, type a
line, press Enter, read the answer, open the settings, click a chip to relay.

What it does not cover: the command itself (Chrome exposes no way to fire a
shortcut), the clipboard, and a real provider. Those are checked by hand on the
machine.

## Limits

- The response body is buffered whole before the 8000-character cap applies.
- The request follows redirects; an `https` endpoint you trust is the mitigation.
- A failure mid-ring leaves the last good answer on screen and reports the
  provider's words in the pair line.
