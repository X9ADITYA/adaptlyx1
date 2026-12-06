# Adaptlyx: Build Playbook

**Hackathon:** Take Off With GenXCode, Track 1: Next-Gen Digital Experiences
**Submission deadline:** 6 Dec 2026, 5:30 PM (aim to submit by 5:15 PM)
**Product:** Adaptlyx, a Chrome extension that adapts any existing website to a user's needs. Tagline: "The web, made easy for you."

---

## PART A: For the human (read this first)

### A1. Where does the Gemini API key go?

- Do NOT paste the key into any prompt, chat, code file, README or GitHub.
- Do NOT give the key to the AI agent.
- You will type it yourself into the extension's **Options page**, after Prompt 1 has built it:
  1. Go to `chrome://extensions`.
  2. Find Adaptlyx and click **Details**.
  3. Click **Extension options**.
  4. Paste the key into the box and click **Save**.
- The extension stores it in `chrome.storage.local` on your own computer.
- If the key ever leaks, delete it in Google AI Studio and create a new one.

### A2. One-time setup

1. Get a Gemini API key from Google AI Studio (done).
2. Create an empty folder named `adaptlyx` on your computer. Point your AI agent at this folder.
3. Open `chrome://extensions`, turn on **Developer mode** (top right).
4. After Prompt 1 is done: click **Load unpacked** and select the `adaptlyx` folder.
5. After every code change, click the **reload icon** on the Adaptlyx card.
6. Open Adaptlyx → **Details** and turn on **Allow access to file URLs** (needed for the demo page).
7. Find the current Gemini model name: open the Gemini API docs, copy the current "Flash" model name and the sample request format, and paste both to the agent when you reach Prompt 5.

### A3. How to work (this prevents expensive mistakes)

- Paste **one prompt at a time**, in order. Never paste two together.
- After each prompt, do the test listed under it. Only move on when the test passes.
- If something breaks, copy the exact error from Chrome (`chrome://extensions` → Adaptlyx → "Errors", or right-click the page → Inspect → Console) and paste it to the agent. Do not guess.
- Keep a copy of the working folder after each passing step (zip it or use git commit). If a later step breaks everything, you can go back.
- Ask the agent to change only what the current prompt asks. If it rewrites other files, tell it to undo that.

### A4. Time plan (work back from 5:30 PM)

| Order | Prompt | Result | Time | Priority |
|---|---|---|---|---|
| 1 | 0 and 1 | Context, skeleton, options page | 30 min | Must |
| 2 | 2 | Font, contrast, buttons (works on px sites) | 45 min | Must |
| 3 | 3 | Quick profiles (no API needed) | 20 min | Must |
| 4 | 4 | Demo hospital page | 20 min | Must |
| 5 | 5 | Natural language to JSON (Gemini) | 45 min | Must |
| 6 | 6 | Translation and simple language | 60 min | Must |
| 7 | 7 | UI polish | 30 min | Must |
| 8 | 8 | Focus mode | 30 min | If time |
| 9 | 9 | Voice input | 30 min | If time |
| 10 | 10 | Privacy audit, README, demo script | 45 min | Must |

Cut order if you run short: voice first, then focus mode. Keep at least 45 minutes at the end for the backup video and submission.

### A5. What must never fail in the demo

1. Quick profiles (work with no internet and no API).
2. Show original / adapted toggle.
3. The hospital demo page.
Natural language and translation are the "wow", but the three items above are your safety net.

---

## PART B: For the AI agent (include this at the top of your session)

You are helping a solo developer build a hackathon project under a hard deadline. A mistake costs them time they do not have. Follow these working rules in every reply:

1. **Do only the current prompt.** Do not start later prompts or add unrequested features.
2. **Do not rewrite files that the current prompt does not touch.** If you must change another file, say which one and why.
3. **Never ask for, print, log or hardcode the Gemini API key.** The user enters it on the Options page.
4. **Keep it simple:** plain JavaScript, Manifest V3, no build step, no frameworks, no TypeScript, no external libraries, no external fonts.
5. **End every reply with a "How to test" section** with exact click-by-click steps, and the expected result.
6. **If you are unsure about an API detail** (especially the Gemini model name or request format), say so and ask the user to paste the current docs. Do not guess.
7. **Give complete files**, not partial snippets with "..." placeholders, unless the prompt says to edit a specific part.
8. If something in a prompt conflicts with Chrome's rules, say so clearly and propose the closest working alternative.

---

## PART C: The prompts (paste one at a time)

### Prompt 0: Context (paste once, first)

```
You are my senior engineer. We are building "Adaptlyx", a Chrome Extension (Manifest V3, plain JavaScript, no build step) for a hackathon. Track: "Next-Gen Digital Experiences". I have about 4 hours, so reliability matters more than features. I work alone and mistakes are expensive, so follow these working rules in every reply: do only the current prompt; do not rewrite files the prompt does not touch; give complete files; end every reply with exact "How to test" steps and the expected result; if unsure about an API detail, tell me and ask for the docs instead of guessing.

PRODUCT: Adaptlyx adapts ANY existing website to a user's needs, locally in their browser. The user describes their difficulty in natural language (e.g. "I only understand Marathi and can't read small text") or taps a quick profile. An LLM (Gemini API) converts the sentence into a strict JSON settings object. Our own code applies those settings to the page's DOM/CSS. Settings are saved in chrome.storage.sync so they follow the user to every website.

CORE PRINCIPLE: The AI decides WHAT to change. Our code controls HOW. The AI never writes code or HTML that we inject.

RULES:
- Manifest V3. All Gemini API calls happen in the background service worker, never in the content script.
- Never clone, replace or remove forms, buttons or inputs. Only change styles and text nodes, so original functionality keeps working.
- Never send input values, passwords or form data to the API. Only send visible static text.
- The Gemini API key is entered by the user on the Options page and stored in chrome.storage.local. Never hardcode it, never log it, never ask me to paste it into chat.
- Everything we change must be reversible (Show original / Reset).
- Keep code simple, commented and working at every step. No frameworks, no TypeScript, no bundler, no external libraries or fonts.
- After each task, tell me exactly how to test it in Chrome.

Settings object used everywhere:
{
  "fontScale": number 1.0-2.0,
  "highContrast": boolean,
  "largeButtons": boolean,
  "focusMode": boolean,
  "language": "English" | "Hindi" | "Marathi",
  "simplifyText": boolean,
  "lineSpacing": number 1.0-2.0,
  "dyslexiaFont": boolean
}

Folder structure:
adaptlyx/
  manifest.json, background.js, content.js, content.css
  popup.html, popup.js, popup.css
  options.html, options.js
  voice.html, voice.js (later)
  demo/hospital.html

Reply "ready" and wait for my next prompt.
```

**Test:** the agent replies "ready". Nothing else to check.

---

### Prompt 1: Skeleton

```
Create the extension skeleton.
- manifest.json (MV3): name "Adaptlyx", version 1.0, permissions: storage, activeTab, scripting; host_permissions: <all_urls>; background service worker background.js; content script content.js + content.css on <all_urls> at document_idle; action popup popup.html; options_page options.html.
- Popup (about 360px wide, simple for now): title "Adaptlyx", subtitle "The web, made easy for you", a textarea "How would you like this website to change?", a mic button (not wired yet), a primary "Adapt this website" button, toggle chips (Large text, High contrast, Focus mode, Simple language), a language dropdown (English, Hindi, Marathi), and "Show original" and "Reset" buttons.
- options.html: a password-type input to save the Gemini API key to chrome.storage.local, with a Save button and a confirmation message ("Key saved"). Never display the saved key in full.
- Wire the popup so clicking a chip updates the settings object, saves it to chrome.storage.sync, and sends it to the active tab via chrome.tabs.sendMessage ("APPLY_SETTINGS").
- content.js is a stub that logs received messages.
```

**Test:**
1. `chrome://extensions` → Load unpacked → select `adaptlyx`. No red "Errors" button should appear.
2. Click the Adaptlyx icon: the popup opens with all controls.
3. Open Details → Extension options: paste your key, click Save, see the confirmation.
4. Open any normal website (for example Wikipedia), click a chip, open the page's Console: you should see the logged message.

---

### Prompt 2: Apply settings (the guaranteed core)

```
Implement content.js and content.css so they apply the settings object to any page.

- Use one injected <style id="adaptlyx-style"> plus classes/CSS variables on <html>, so everything is reversible.
- FONT SCALING must work on sites that use px font sizes. Do NOT rely on root font-size. When fontScale != 1, walk text-bearing elements (p, li, a, span, td, th, label, h1-h6, button, input, select, textarea, and divs with direct text), read each element's computed font-size once, store the original in a data attribute (data-adaptlyx-orig), and set font-size = original * fontScale as an inline style with !important. Reset restores the original. Process in chunks with requestAnimationFrame so big pages don't freeze, and handle newly added elements with a debounced MutationObserver. Add overflow-wrap:anywhere on body so enlarged text doesn't break layouts.
- highContrast: dark background, light text, strong link colours, visible focus outlines. Leave images and video unaffected.
- largeButtons: bigger min-height, padding and font size for button, a, input[type=submit], select.
- lineSpacing and dyslexiaFont (readable system font stack, wider letter spacing).
- Message listener: "APPLY_SETTINGS" applies, "RESET" removes everything and restores the original page.
- On every page load, read settings from chrome.storage.sync and auto-apply them (this is how preferences follow the user across websites).
- Add a floating pill in the bottom-right corner, rendered in a Shadow DOM so site CSS can't affect it: "Adapted ✓ · Show original", which toggles between original and adapted.
```

**Test:** on Wikipedia, click "Large text" and "High contrast": text grows, colours change. Click "Show original": the page returns exactly. Open a second site: the settings are already applied.

---

### Prompt 3: Quick profiles (works with no API)

```
Add a "Quick profiles" row to the popup with 4 buttons. Each applies instantly with NO API call and saves to storage:
- "Elderly": fontScale 1.6, largeButtons, lineSpacing 1.6, focusMode
- "Low vision": fontScale 1.8, highContrast, largeButtons
- "Dyslexia": dyslexiaFont, lineSpacing 1.8, fontScale 1.2
- "Marathi + simple": language Marathi, simplifyText, fontScale 1.4, focusMode
(Translation for the last one will be wired in a later prompt.)
After any adaptation, show a "What changed" row of small chips in the popup (e.g. "Text +60%", "Large buttons", "Marathi", "Simple words").
```

**Test:** tap each profile on a normal website. The page changes immediately and the "What changed" chips appear. Turn Wi-Fi off and repeat: it still works.

---

### Prompt 4: Hero demo page

```
Create demo/hospital.html: a deliberately cluttered, realistic "CityCare Medical Centre" appointment page. Include a top announcement banner, a cookie bar, a rotating promo box, a sidebar full of links and ads, small 12px low-contrast text, heavy medical jargon (e.g. "Otorhinolaryngology (ENT)", "Outpatient registration", "Prophylactic diagnostic packages"), a working appointment form (specialty dropdown, date, name, phone, Submit button that shows a success message), and a footer with terms. Use px font sizes everywhere, as real sites do. One file of pure HTML/CSS/JS that works via file://. Remind me to enable "Allow access to file URLs" for Adaptlyx at chrome://extensions.
```

**Test:** open the file in Chrome (drag it into a tab). Tap each quick profile. Fill in the form and submit it with and without adaptation: it must work in both cases.

---

### Prompt 5: Natural language to JSON

Before pasting this: open the current Gemini API docs, copy the current Flash model name and the sample request (REST) format, and paste them into the chat together with the prompt.

```
Implement natural-language adaptation.
- In background.js, handle the message "NL_REQUEST" with {userText, currentSettings}.
- Call the Gemini API with a current Gemini Flash model (model name in one constant at the top of the file). Send a system instruction plus the user text, with responseMimeType "application/json" and a responseSchema matching the settings object. Follow the API docs I pasted exactly. Read the API key from chrome.storage.local, and never log it.
- System instruction: "You convert a user's description of their difficulties using websites into a JSON settings object. Only output JSON matching the schema. Be generous: if the user says they cannot read small text, set fontScale to at least 1.5. If they mention a language, set it. If they say they are confused or not comfortable, set simplifyText and focusMode to true. Merge with currentSettings; do not reset values the user did not mention."
- Validate and clamp the result (fontScale 1-2, lineSpacing 1-2, allowed languages only), save to chrome.storage.sync, and return it to the popup.
- Popup: on "Adapt this website", send NL_REQUEST, apply the result to the active tab, and show the "What changed" chips plus a one-line plain-language summary.
- Handle errors (missing API key, network failure, invalid JSON, rate limit) with friendly messages. If the API fails, tell the user the quick profiles still work.
```

**Test:** on the demo page, type "I can't read small text" and click Adapt: text gets larger. Try "I only understand Marathi". Remove the key in Options and try again: you should see a friendly error, not a crash.

---

### Prompt 6: Translation and simplification

```
Implement text translation/simplification in content.js + background.js.
- When settings.language != "English" or settings.simplifyText is true, collect visible text nodes from headings, p, li, label, button, a, td, th, span. Skip script, style, input values, textarea, password fields, hidden elements, and very short or empty text.
- Cap at 120 items per page, prioritizing items in the viewport. Send them in batches of 40 ("TRANSLATE_BATCH") so the first visible text appears quickly. Gemini prompt: "Rewrite each item in simple, everyday {language} that a person with low literacy can understand. Keep meaning, numbers, names, dates and medical/legal facts exact. Return a JSON array of {i, text}." Use responseSchema.
- Replace only text node contents (keep elements intact). Store each original in a Map so "Show original" and RESET restore it exactly.
- LOOP GUARD: set a flag (isApplying = true) while writing translated text and ignore MutationObserver records produced by our own changes. Mark processed nodes in a WeakSet so they are never re-sent. Use a debounced MutationObserver for new content, processing only new nodes.
- If a batch fails, leave the page unchanged and show a small "Couldn't translate, try again" message.
- Cache results in chrome.storage.local keyed by a hash of (url + text + language + simplify), so repeat visits are instant.
- Show a small non-blocking "Adapting…" indicator while waiting.
- Add a "Pre-warm demo" button on the options page that runs translation on the currently open tab so the cache is filled before the demo.
```

**Test:** on the demo page choose Marathi: the text changes to simple Marathi, in batches. Click Show original: the exact English returns. Reload the page: the Marathi appears much faster (cache). Check that the form still submits.

---

### Prompt 7: UI polish (judges see this first)

```
Polish the popup to look like a finished product:
- White card, 14px rounded corners, soft shadow, one accent colour (indigo #4F46E5), system font, generous spacing.
- Header with a small inline-SVG logo mark, the name "Adaptlyx" and the tagline "The web, made easy for you".
- Textarea with placeholder examples, plus three clickable example chips under it ("I can't read small text", "Marathi, please", "Too cluttered, I get confused") that fill the textarea.
- Quick profiles as friendly buttons with small icons.
- Loading state on the Adapt button (spinner + "Adapting…") and a green success state.
- Active toggle chips clearly highlighted.
- Footer: "🔒 Only visible text is sent. Never your forms or passwords."
- Polish the in-page floating pill: rounded, small, "Adapted ✓ · Show original".
Keep it light: no external libraries or fonts.
```

**Test:** open the popup and check that everything looks clean, buttons show loading and success states, and no function from earlier prompts has broken (re-run the Prompt 3 and 5 tests quickly).

---

### Prompt 8: Focus mode (if time)

```
Implement focus mode in content.js.
- Identify the main content container (main, [role=main], article, or the largest text block), centre it with max-width 800px, and de-emphasize the rest (reduced opacity or collapsed) rather than deleting it.
- Hide, via a reversible CSS class, elements whose id/class contains: ad, advert, banner, promo, popup, modal, newsletter, cookie, sidebar, widget, social, share, sticky-footer.
- NEVER hide: main, article, primary nav, header, forms, inputs, buttons inside forms, or anything containing a form.
- Fully reversible via RESET and "Show original".
```

**Test:** on the demo page the banner, cookie bar, promo and sidebar disappear, and the appointment form stays visible and usable. Show original brings everything back.

---

### Prompt 9: Voice input (if time, treat as a bonus)

```
Add voice input to the popup using webkitSpeechRecognition. The mic button starts/stops listening, with a language selector (en-IN, hi-IN, mr-IN). Put the transcript in the textarea and automatically trigger "Adapt this website" when speech ends. If speech recognition is blocked inside the popup, add a fallback: open a small page (voice.html) in a window that does the recognition and sends the transcript back via messaging. Show friendly permission-error messages. The extension must work fully without voice.
```

**Test:** click the mic, allow the microphone, and say "I can't read small text". If recognition fails in the popup, check that the voice.html fallback opens. Marathi recognition may be unreliable, so test Hindi and English too.

---

### Prompt 10: Privacy audit, README and demo script

```
Final pass:
1. Audit the code and confirm that only visible static text is ever sent to the API, never form values, passwords or personal data. Show me the exact code that enforces this.
2. Make sure Reset and Show original fully restore the page (text, fonts, styles, hidden elements).
3. Show "Profile saved, follows you across websites" after saving.
4. Test on demo/hospital.html, a Wikipedia article and one simple information page. Fix layout breakages or tell me which CSS to relax.
5. Confirm the API key is not present anywhere in the code, README or logs.
6. Write README.md: problem, solution, ASCII architecture diagram, setup steps (load unpacked, add API key on the Options page), features, privacy approach, limitations, future work (server proxy for the API key, Firefox/Safari support, saved voice profiles).
7. Give me a 2-minute demo script with exact steps and the sentences to say.
```

**Test:** read the privacy audit output yourself and check the code it points to. Make sure the README renders properly.

---

## PART D: Demo and submission

### The 2-minute demo flow
1. Open the cluttered hospital page. Say: "This is what millions of people face."
2. Tap **Marathi + simple**, or type "I only understand Marathi and can't read small text." The page transforms.
3. Point at the "What changed" chips, then click **Show original** and back to adapted, to prove nothing is broken.
4. Open a Wikipedia article and show that the profile followed you with no setup.
5. Close with: "Describe your difficulty once, in your own language, and every website adapts to you."

### One-line pitch
> "Every website is built for an average user. Adaptlyx lets anyone describe their difficulty once, in their own language, and the web adapts to them."

### Track 1 alignment (be honest in the pitch)
- **AI-powered applications:** an LLM interprets natural language and drives the interface changes.
- **Futuristic digital experiences:** a personalised web for every user.
- **Smart ecosystems:** one profile adapts many unrelated websites.
- **Problems that matter:** language, age, disability and low digital literacy block access to essential services.
- **Cybersecurity:** privacy by design (no form data or passwords sent, AI never injects code). Claim this as a design principle, not as a security product.

### Final checklist
- [ ] Ask the organisers (Rohit Yadav, 9881842449) what the submission format is (GitHub link, video or live demo).
- [ ] Run the full demo three times, once with Wi-Fi off (profiles and cache should still work).
- [ ] Run "Pre-warm demo" on the hospital page before presenting.
- [ ] Record a backup demo video.
- [ ] Make sure the API key is NOT in the code, the README or any GitHub repo.
- [ ] Search Google and the Chrome Web Store once for the name "Adaptlyx".
- [ ] In the pitch, say that it works on most content websites, and that a few restricted pages cannot be modified by any extension.
- [ ] Submit by 5:15 PM.
