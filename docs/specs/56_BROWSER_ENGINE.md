# QA browser: Obscura

Obscura ([h4ckf0r0day/obscura](https://github.com/h4ckf0r0day/obscura), v0.2.9) is the
default browser for QA scripts that open one with `openBrowser()` from `tests/lib/engine.mjs`.
Chrome is used there only where Obscura cannot do the job. Two scripts use it today:
`account-free-qa` (Obscura) and `account-free-network-audit` (Chrome). The others start
Playwright's own browser, directly or through `tests/lib/browser.mjs`, and ignore `QA_ENGINE`.
Facts below were measured on 2026-12-25.

## Install

1. Download `obscura-x86_64-windows.zip` from the v0.2.9 release.
2. Run `Get-FileHash <zip>` and compare it with the SHA-256 digest GitHub shows for the
   file. The one installed here starts `3f0b770e` and ends `4e9`.
3. Scan it with Defender. The binaries are unsigned. Defender found nothing on 2026-12-25.
4. Extract into `%LOCALAPPDATA%\obscura\v0.2.9\`. You should have `obscura.exe`,
   `obscura-worker.exe` and two VC runtime DLLs.

## Run

Run harnesses from the repository root, as before (`tests/README.md`).

| Variable        | Effect                                                             |
| --------------- | ------------------------------------------------------------------ |
| none            | Obscura, unless the script gives a reason to use Chrome            |
| `QA_ENGINE`     | `chrome` or `obscura` forces that browser. Other values are errors |
| `CHANNEL`       | Chrome runs only: `chrome` uses the installed one, not Playwright's |
| `OBSCURA_BIN`   | Path to another Obscura executable                                 |
| `QA_ENGINE_LOG` | Any value shows Obscura's error output                             |

## How the browser is chosen

`QA_ENGINE` wins. Otherwise a script that passes `chromeBecause` gets Chrome, and every
other script that uses `openBrowser()` gets Obscura. Each run prints which browser it used,
and why if it is Chrome.

There is never a silent fallback. A missing or broken Obscura is an error. The executable
is `OBSCURA_BIN`, else the install folder above, else `obscura` on `PATH`.

`QA_ENGINE=obscura` also forces Obscura on scripts that need Chrome. Expect those to fail.

Obscura speaks only the Chrome DevTools Protocol, so Playwright connects with
`connectOverCDP`. It is started with `--allow-private-network`, because the app under test
is on `127.0.0.1`. No stealth mode, persistent
fingerprint or proxy is used.

## Known gaps

A capability check on 2026-12-25 passed 22 of 22 in Chrome and 14 of 22 in Obscura.
That script is not in this repository.

| Gap in Obscura                                        | Consequence                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------- |
| Tab does not move focus                               | Check keyboard order in Chrome                                |
| No `importScripts` in workers                         | Workers that load scripts this way do not run                 |
| No `DataTransfer` (two checks: from memory, from disk) | File inputs cannot be filled                                  |
| No download event                                     | Downloads cannot be tested                                    |
| A PDF is a picture with no text layer                 | Cannot make test documents                                    |
| No relative colours (`oklch(from ...)`)               | The app falls back to its plain look                          |
| `prefers-reduced-transparency: reduce` styles apply to everyone | Surfaces differ from what most students see         |

**A colour or contrast pass in Obscura is not evidence of what students see.** Because of
the last two gaps, run those checks with `QA_ENGINE=chrome`.

`engine.mjs` has two workarounds, for Obscura only:

- It adds `value` to the `HTMLSelectElement` and `HTMLTextAreaElement` prototypes. Without
  it, pages with a Radix select crashed.
- It replaces `Date` when a script fixes the clock, because Playwright's clock overflows
  Obscura's stack. Only `context.clock.setFixedTime` is covered. Timers still run.

## Add a script

- Open the browser with `openBrowser()` from `tests/lib/engine.mjs`.
- Create pages with `browser.newContext()` or `browser.newPage()`.
- Fix the time with `context.clock.setFixedTime`, not `page.clock`.
- Get past the first-run Terms page. Otherwise every route shows that page and the script checks nothing else.
- Try Obscura first. If it cannot do the job, pass `chromeBecause` with the real reason:
  `openBrowser({ chromeBecause: 'it chooses files, and Obscura has no DataTransfer' })`.

## Upgrade

1. Install the new version in its own folder, as above.
2. Change `OBSCURA_VERSION` in `tests/lib/engine.mjs`.
3. For each gap that closed, remove the matching workaround or `chromeBecause`, and rerun
   that script. Then update this file.
