# Calm mode

A Chrome extension that quiets pushy pages, only on sites you choose. It:

- hides marketing pop-ups, such as newsletter and discount boxes;
- hides countdown, "only 2 left" and "people are viewing" messages;
- pauses videos that start by themselves.

It never clicks anything, so it never accepts cookies for you. It is built to leave security,
fraud, error, sign-in, payment, age and legal messages alone. It has no accounts and no tracking,
and it sends nothing anywhere.

It works by guessing from words on the page. **It will miss things, and it can guess wrong.**

| Before | After | The extension's window |
| --- | --- | --- |
| ![A made-up shop with a newsletter pop-up](docs/before.png) | ![The same shop with the pop-up and hurry-up messages hidden](docs/after.png) | ![List of hidden items with Show again buttons](docs/popup.png) |

The shop in these pictures is made up.

## Setup

It is not in the Chrome Web Store. Load it yourself:

1. Download this repository (*Code > Download ZIP*) and unzip it, or clone it.
2. Open `chrome://extensions` in Chrome.
3. Turn on *Developer mode*.
4. Press *Load unpacked* and choose the `extension` folder.
5. Pin *Calm mode* from the puzzle-piece menu so it is easy to reach.

## Using it

1. Open a site, open Calm mode and switch on *On for this site*. Chrome asks you to allow access
   to that site.
2. The window lists what was hidden on this page. *Show again* brings one back. *Play again*
   starts a paused video, or use the video's own play button.
3. *Turn everything off* puts open pages back without reloading them and gives back all site
   access, in one click. Videos that were paused stay paused.

Keyboard: Tab moves between controls, Space flips the switch and Enter presses a button.

## Permissions

| Permission | Why |
| --- | --- |
| `activeTab` | To read the address of the tab you open the window on. |
| `scripting` | To run the page script on sites you turned on. |
| `storage` | To tell open pages which sites are on. |
| Site access (optional) | Asked one site at a time when you switch it on. Removed when you switch it off. |

The manifest lists `http://*/*` and `https://*/*` as *optional*, which lets the extension ask for
whichever site you are on. It has no site access when installed. A permission covers one host
name over either `http` or `https`, on any port.

## What it leaves alone

The safety check runs first and wins over every hide rule. It skips anything with words or page
markings about cookies, consent, privacy and legal notices, security, fraud, errors, warnings,
sign-in, passwords, codes, payment, checkout, your account, age, or real deadlines (session
time-outs, exams, auctions, tickets, bookings). It skips alert messages and boxes with password,
payment or code fields. It does nothing on addresses that look like cart, checkout, sign-in or
account pages, and hides nothing on pages that say they are not in English. When unsure, it
leaves things visible.

It hides with a style it can undo. It never removes page content. If hiding a pop-up leaves the
page unable to scroll, it turns scrolling back on, and undoes that when the pop-up returns.

## Tests

```sh
npm ci
npx playwright install chromium   # first time only
npm test                          # rule tests
npm run test:e2e                  # loads the extension in Chromium on made-up pages
npm run screenshots               # remakes docs/*.png
```

Automation cannot click Chrome's permission prompt. The tests grant access to `localhost` by
first loading a copy of the manifest that requires it, then loading the real one. **The prompt
itself is not tested.** Test it by hand once: switch a site on, allow it, and check that the page
calms down.

## Limitations

- The rules are English-only guesses. They will miss pop-ups and hurry-up messages, and they can
  hide something you wanted. Use *Show again* or turn the site off.
- A warning written without any of the words above could be hidden if it also looks like
  marketing.
- Many real marketing pop-ups stay, because their small print says things like "accept" or
  "your account".
- Pop-ups built with the browser's own modal dialog stay, because hiding one would leave the page
  unclickable.
- Content inside frames or shadow DOM is not checked.
- A countdown with no sales words next to it stays. So does any message that includes a price.
- A video that starts within a few seconds of your click or key press is treated as yours.
  Sound without a video element is not stopped.
- A pop-up can appear for a moment before it is hidden.
- If you reload or remove the extension, reload open pages.
- Tested only with Playwright's Chromium on made-up pages. Not tested in regular Chrome, on real
  websites, with Chrome's permission prompt, or with a screen reader.
- No ad blocking, no other browsers, not published to the Chrome Web Store.

## License

[MIT](LICENSE). The extension ships no third-party code; see [THIRD_PARTY.md](THIRD_PARTY.md).
