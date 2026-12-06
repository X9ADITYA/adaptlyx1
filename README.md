# Adaptlyx

Adaptlyx is a Manifest V3 Chrome extension that adapts websites to a person's reading, language, and accessibility preferences. Describe what would help, choose a quick profile, or adjust settings directly. The extension applies validated settings locally to the current page and saves preferences so they follow the user across sites.

## Problem

Websites often assume one reading level, language, and way of interacting. Small text, crowded layouts, and unfamiliar wording can make essential information difficult to use.

## Solution

Adaptlyx turns a user's request into a small, strict settings object. Extension code—not the AI—changes page styles and eligible text nodes. Changes can be reversed with **Show original** or **Reset**.

## Architecture

```text
                         +----------------------+
 Natural-language ----> | popup.js              |
 request / profile      | settings + controls   |
                         +----------+-----------+
                                    |
                         NL_REQUEST / settings
                                    v
                         +----------------------+
                         | background.js        |
                         | validates requests   |
                         | Gemini API calls     |
                         +----+------------+----+
                              |            |
                    validated settings     | translation batches
                              v            v
                   chrome.storage.sync   Gemini API
                              |            ^
                              v            |
 Website <------------ content.js + content.css
                         | reversible DOM/CSS
                         | local text cache
                         v
                   chrome.storage.local

 Options page --> API key in chrome.storage.local
 Voice input --> voice.html --> background message
                           --> popup resumes request
```

## Features

- Quick profiles for elderly users, low vision, dyslexia, and Marathi + simple language.
- Natural-language requests interpreted by Gemini into validated settings.
- Larger text, high contrast, larger buttons, line spacing, dyslexia-friendly styling, and focus mode.
- Visible-text translation and simplification in batches, with a local translation cache.
- Reversible **Show original** and **Reset** controls.
- Optional voice input in English (India), Hindi (India), and Marathi (India), with a fallback page.
- Preferences saved in `chrome.storage.sync`; the Gemini API key stays in `chrome.storage.local`.

## Setup

1. Use Google Chrome and open `chrome://extensions`.
2. Enable **Developer mode**, choose **Load unpacked**, and select the folder containing `manifest.json`.
3. Open Adaptlyx's **Options** page, enter your own Gemini API key, and select **Save**. The key is stored locally by the extension; do not put it in this repository.
4. Open a website and click the Adaptlyx toolbar icon. Try a quick profile or describe a change.
5. To use the local hospital demo, open `demo/hospital.html`. If Chrome blocks extension access to local files, enable **Allow access to file URLs** for Adaptlyx in the extension details.

There is no build step or external runtime dependency. Reload the extension from `chrome://extensions` after changing its code.

## Privacy approach and audit boundary

- The content script selects visible text nodes under a fixed set of text elements. It skips form controls, option elements, contenteditable regions, and hidden text before creating translation batches. See `TRANSLATION_EXCLUDED_SELECTOR`, `isVisibleTextNode`, and `collectTranslationCandidates` in [content.js](./content.js).
- The translation message contains the selected text nodes and translation settings. The page URL is used only to make a local cache key; it is not included in the Gemini prompt. See the `TRANSLATE_BATCH` send in [content.js](./content.js) and `handleTranslationBatch` in [background.js](./background.js).
- Input, password, select, and textarea values are not read by the translation collector. The extension does not serialize forms or send form submissions.
- Natural-language requests—and voice transcripts after recognition—are also intentionally sent to Gemini so it can interpret the user's request. Do not include personal or medical details in those requests.
- **Important limitation:** there is no reliable general-purpose personal-information detector. Text rendered visibly outside form controls could itself contain a name, address, or other personal information and may be selected for translation. Do not use translation on pages that display information you do not want sent to Gemini.
- The API key is read from local extension storage and sent in the request header by the background service worker. It is not hardcoded or intentionally logged. HTTP error messages redact the key if it appears in the response.
- Gemini returns settings or translation text only. The content script applies those values as styles or text-node replacements; it does not execute AI-generated code or HTML.
- Voice recognition is provided by the browser's SpeechRecognition implementation. Microphone and network requirements, and speech-processing behavior, depend on the browser.

Adaptlyx is an accessibility prototype, not a security or medical product. Treat translations as assistance and verify important medical, legal, or emergency information with its source.

## Limitations

- Gemini features require an API key and network access. Quick profiles and existing cached translations can be used without a new Gemini request.
- Translation quality and recognition accuracy vary by page, language, and browser. Voice may be unavailable or require microphone permission.
- Focus mode uses page structure and class/id name heuristics; some sites may need CSS adjustments.
- Browser-protected pages and some sites with restrictive page architectures cannot be modified by extensions.
- Current implementation targets Chrome Manifest V3; Firefox and Safari are not supported.

## Future work

- Add a server-side proxy option so users do not need to store an API key in the extension.
- Add Firefox and Safari support.
- Save and manage voice profiles.

## Two-minute demo script

| Time | Demo step and words |
| --- | --- |
| 0:00–0:15 | Open `demo/hospital.html`. Say: **“Every website assumes everyone reads the same way. This is what that can look like when a page is crowded and hard to read.”** |
| 0:15–0:40 | Open Adaptlyx and choose **Marathi + simple**, or enter: **“I only understand Marathi and can't read small text.”** Click **Adapt this website**. Say: **“I describe the barrier in my own words; the AI returns settings, and the extension applies them.”** |
| 0:40–0:55 | Point to **What changed** and the larger/translated page text. Say: **“The page changes without replacing its controls or sending form values.”** |
| 0:55–1:15 | Click **Show original**, then use the floating **Adapt page** pill to restore the adaptation. Fill the demo form with dummy details and submit it. Say: **“I can reverse the changes, and the original demo form still works locally.”** |
| 1:15–1:35 | Open a Wikipedia article in another tab. Show the saved profile applying there. Say: **“The preference follows me to another site; I don't have to configure every page.”** |
| 1:35–2:00 | Return to the demo, use **Reset**, and close with: **“Describe your difficulty once, in your own language, and the web adapts to you. Adaptlyx is a prototype, and important information should always be checked with its source.”** |

One-line pitch: **“Every website is built for an average user. Adaptlyx lets anyone describe their difficulty once, in their own language, and the web adapts to them.”**
