# L1 Translator — Chrome popup

A translator in the browser toolbar: select a line on a page, press the shortcut,
read the translation.

![The popup with a translation](shots/popup-result.png)

```
$ npm test
ok   the ring is the three visible chips
ALL PASS
```

- **What it is:** a Manifest V3 extension with a popup, a toolbar icon and one
  keyboard shortcut.
- **What it does:** it translates the selection from the page, or a line you type,
  into any of 42 target languages, and puts the answer on the clipboard.
- **What it needs:** Chrome 127 or newer, a key for an OpenAI-compatible endpoint,
  and nothing else. No account, no server of ours.
- **How to start:** `chrome://extensions` → *Developer mode* → *Load unpacked* →
  this folder. Then paste the key into the popup's settings.

## Install

1. Download the repository as an archive and unpack it, or clone it.
2. Open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked**
   and pick the folder that holds `manifest.json`.
3. Pin the icon to the toolbar.
4. Open the popup, press the settings glyph, paste the provider key.

The shortcut is `Ctrl+Shift+Y` (`Command+Shift+Y` on macOS). Chrome allows four
suggested shortcuts per extension; rebind this one at
`chrome://extensions/shortcuts`.

Any OpenAI-compatible endpoint works: set it under **Endpoint** together with the
key and the model. Chrome asks for access to that host the first time, because the
manifest cannot name a host you have not chosen yet.

## Use

| Where | What it does |
|---|---|
| `Ctrl+Shift+Y` | translates the selected text and opens the popup |
| toolbar icon | opens the popup with the text from before |
| grab icon | takes the selection from the page now |
| copy icon | copies the translation again |
| `RU` `DE` `EN` chips | each click steps the ring one language further and relays the text into it |
| ⇄ on the pair line | translates the answer back, and the pair turns round |
| ↻ on the pair line | repeats the request after a failure |
| `History` | folds the last twenty pairs open; a click brings one back |
| `Enter`, `Esc` | translates the typed line, closes the popup |

The chips are a ring, not three buttons: the highlighted chip is the language in
force, and any click moves one step further — RU → DE → EN → RU — and translates the
text into it. The next click relays the answer on, so a run of clicks carries the
line round the ring.

## Settings

| Where | Holds |
|---|---|
| the popup's settings glyph | `apiKey`, `model`, `fallbackModel`, `endpoint`, `maxChars`, the target language and the picker for all 42 |
| `chrome.storage.local` | the same fields, plus the history of twenty pairs |

The key is stored in the browser profile **unencrypted**, like a cookie: it is not
sent anywhere except the endpoint you configured, and `chrome.storage.sync` is
deliberately not used, because sync would upload it to Google.

## Permissions

| Permission | Why |
|---|---|
| `activeTab` | read the selection of the tab you invoked it on, and only then |
| `scripting` | run that one read; nothing is injected at page load |
| `storage` | the key, the settings, the history |
| `https://integrate.api.nvidia.com/*` | the default endpoint; other hosts are asked for when you save them |

No content script runs on any page. The extension holds no standing access to a
site.

## Develop

```sh
npm test                      # 77 assertions over lib/model.js
node scripts/verify-extension.mjs   # loads the extension in headless Chromium,
                                     # translates through a stub provider, writes
                                     # shots/popup-result.png and popup-settings.png
python3 scripts/make-icons.py # icons from l1-icon.svg
```

`docs/development.md` carries the rest: the layout, the ring, the model order and
the limits.

## License

MIT. See `LICENSE`.
