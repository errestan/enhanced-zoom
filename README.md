# Enhanced Zoom

A GNOME Shell extension that keeps the Zoom magnifier following the text cursor
when the cursor is at the end of a text field.

Without it, caret tracking stops whenever you type at the end of the text, the
most common case. Tracking works again only when there is at least one character
to the right of the cursor.

## What it fixes

| Where | Cause | What the extension does |
|---|---|---|
| Firefox and Chromium web pages, Firefox URL bar | The browser reports an empty `(0,0 0x0)` rectangle for the position after the last character, and the magnifier ignores it | Uses the right edge of the previous character instead |
| Activities search, Run a Command (Alt+F2) and other shell entries | Clutter keeps the cursor position at `-1` while you type at the end, so no `text-caret-moved` event is sent ([mutter#3963](https://gitlab.gnome.org/GNOME/mutter/-/work_items/3963), [mutter!4329](https://gitlab.gnome.org/GNOME/mutter/-/merge_requests/4329)) | Sends the missing event for the focused entry |

## Chromium-based browsers

Chromium, Chrome, Brave and other Chromium-based browsers on Linux keep their
accessibility support switched off unless they find Orca running. The magnifier
alone does not switch it on, so these browsers send no caret or focus events.

To switch it on, start the browser with `--force-renderer-accessibility=complete`.
For Brave installed from its RPM, make a user copy of its launcher:

```sh
sed 's|^Exec=/usr/bin/brave-browser-stable|& --force-renderer-accessibility=complete|' \
    /usr/share/applications/brave-browser.desktop \
    > ~/.local/share/applications/brave-browser.desktop
```

Delete that file to undo it. Full accessibility support uses more memory and CPU.

Even with it switched on, the Chromium address bar still cannot be tracked:
Chromium reports `(0,0 0x0)` for every position in its own toolbar fields, so
there is nothing for the magnifier or this extension to use.

## Known limits

- The position is approximate after a trailing newline and in right-to-left text.
- The extension is not active on the lock screen.
- GTK 4 single-line entries and multi-line text views have separate tracking
  problems that this extension does not fix.
- Supports GNOME Shell 51 only. The extension replaces a private magnifier
  method, so check `ZoomRegion._updateCaret()` in `js/ui/magnifier.js` is
  unchanged before adding a new version to `metadata.json`.

## Install

Build the zip and install it:

```sh
gnome-extensions pack --force --extra-source=LICENSE .
gnome-extensions install --force enhanced-zoom@errestan.github.io.shell-extension.zip
```

Log out and back in, then enable it:

```sh
gnome-extensions enable enhanced-zoom@errestan.github.io
```

## Development

Lint with GNOME Shell's ESLint rules:

```sh
npm install
npx eslint .
```

## License

GPL-2.0-or-later. See `LICENSE`. `updateCaret()` in `extension.js` is adapted
from GNOME Shell's `js/ui/magnifier.js`.
