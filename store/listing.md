# Chrome Web Store listing

Text to paste into the Chrome Web Store developer dashboard.

## Package

`bash tools/package.sh` builds `dist/env-marker-<version>.zip`. Upload that file.

## Store listing

- **Name:** taken from the package (`Env Marker: label production and test sites`).
- **Summary:** taken from the package (the manifest description).
- **Category:** Developer Tools
- **Language:** English (the package also contains Indonesian)
- **Icon:** `src/icons/default-128.png`
- **Screenshots (1280×800):** `store/screenshot-1-label-a-site.png`, `store/screenshot-2-your-labels.png`
- **Small promo tile (440×280):** `store/promo-small-440x280.png`
- **Homepage URL:** https://github.com/caturseptian/env-marker
- **Support URL:** https://github.com/caturseptian/env-marker/issues

### Description

```
Never try something on production by mistake again.

Env Marker puts a colored line along the top of a website and its label in the bottom-left corner, so you can tell production from staging, test or any other environment at a glance. The toolbar icon takes the label's color and first letter too.

HOW IT WORKS
1. Open a website.
2. Click the Env Marker icon and choose a label, for example PRODUCTION.
3. The first time, your browser asks for permission for that one website. Choose "Allow".
The line appears right away, and every time you open that website again.

YOUR OWN LABELS
Rename labels in any language, pick any color, add up to 20 labels and delete them. See all labeled websites in one place and change or remove their label. Changes appear immediately on open pages.

PRIVATE BY DESIGN
- No network access at all: the extension's security policy blocks every outgoing connection.
- No tracking, no analytics, no ads, no remote code.
- It does not read the pages you visit.
- Access is asked for one website at a time, only for websites you label, and removed when you remove the label.
- Everything is stored only in your browser.

Free and open source (MIT): https://github.com/caturseptian/env-marker
```

## Privacy practices

- **Single purpose:**
  `Shows a colored line and a label chosen by the user on websites the user labeled, so production websites are not mistaken for test websites.`
- **Permission justifications:**
  - `storage`: `Stores the user's labels (name and color) and the list of websites the user labeled, only in the browser.`
  - `scripting`: `Adds the colored line and label to websites the user labeled, as a style sheet, and registers a one-line script for those websites that asks the extension to show the label.`
  - `activeTab`: `Reads the address of the current tab when the user clicks the toolbar icon, to show and change the label of that website.`
  - `declarativeContent`: `Changes the toolbar icon to the label's color on labeled websites without needing access to those websites.`
  - Host permission (optional, `*://*/*`): `Requested one website at a time, only when the user labels that website, so the colored line can appear there. Removed when the user removes the label.`
- **Remote code:** No, I am not using remote code.
- **Data usage:** collects none of the listed data types. Tick the three certifications
  (no selling, no unrelated use, no creditworthiness use).
- **Privacy policy URL:** https://github.com/caturseptian/env-marker/blob/main/PRIVACY.md
