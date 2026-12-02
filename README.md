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
| Firefox rich-text editors (`contenteditable`, as used by many chat and comment boxes) | The caret event comes from the paragraph holding the caret, but only the editor is focused, and the magnifier ignores events from unfocused objects | Checks focus on the editor that contains the paragraph |
| Chromium-based apps (Brave, Electron apps such as Joplin) | Chromium's window coordinates for page content leave out its title bar, menu bar and shadow, so the magnifier lands above and left of the caret | Uses Chromium's screen coordinates, measured from the window's buffer |
| GTK 3 message dialogs, such as the SSH PIN prompt (`gnome-ssh-askpass`) | The magnifier only accepts text inside frames, dialogs and windows, and GTK 3 gives message dialogs the alert role | Also accepts text inside alerts |
| Activities search, Run a Command (Alt+F2) and other shell entries | Clutter keeps the cursor position at `-1` while you type at the end, so no `text-caret-moved` event is sent ([mutter#3963](https://gitlab.gnome.org/GNOME/mutter/-/work_items/3963), [mutter!4329](https://gitlab.gnome.org/GNOME/mutter/-/merge_requests/4329)) | Sends the missing event for the focused entry |

## Chromium-based browsers

Chromium, Chrome, Brave and other Chromium-based browsers on Linux keep their
accessibility support switched off unless they find Orca running. The magnifier
alone does not switch it on, so these browsers send no caret or focus events.

To switch it on, start the browser with `--force-renderer-accessibility`.
For Brave installed from its RPM, make user copies of its launchers. Brave
ships two: `brave-browser.desktop` for the app grid and default-browser setting,
and a hidden `com.brave.Browser.desktop` used when links open through the
desktop portal.

```sh
for f in brave-browser.desktop com.brave.Browser.desktop; do
    sed 's|^Exec=/usr/bin/brave-browser-stable|& --force-renderer-accessibility|' \
        "/usr/share/applications/$f" > "$HOME/.local/share/applications/$f"
done
```

Quit Brave completely, including any background process, before starting it
again. Delete the two files to undo it. Because they are copies, they do not pick
up later changes to Brave's own launchers. Full accessibility support uses more
memory and CPU.

Electron apps (Discord, Joplin, Proton Pass and others) are built on Chromium
and need the same flag. For an app installed from Flathub, copy its launcher
and add the flag after the app ID. Most Flathub Electron apps pass extra
arguments through to Electron:

```sh
app=com.discordapp.Discord
sed -E "s#^(Exec=.*flatpak run .*) ($app)( |\$)#\1 \2 --force-renderer-accessibility\3#" \
    "/var/lib/flatpak/exports/share/applications/$app.desktop" \
    > "$HOME/.local/share/applications/$app.desktop"
```

For an AppImage, add the flag to the `Exec` line of its launcher.

Use the flag without a value. Some apps check their arguments against a list
of known flags: Joplin accepts `--force-renderer-accessibility` but rejects
`--force-renderer-accessibility=complete` as an unknown flag. Without a value,
Chromium switches on full accessibility support anyway.

Setting `ACCESSIBILITY_ENABLED=1` in the environment is not enough: Chromium
then registers its windows with the accessibility bus but exposes nothing
inside them.

Even with it switched on, the Chromium address bar still cannot be tracked:
Chromium reports `(0,0 0x0)` for every position in its own toolbar fields, so
there is nothing for the magnifier or this extension to use.

## Known limits

- The position is approximate in right-to-left text.
- The extension is not active on the lock screen.
- GTK 4 single-line entries and multi-line text views have separate tracking
  problems that this extension does not fix.
- Supports GNOME Shell 51 only. The extension replaces private magnifier
  code, so check `ZoomRegion._updateCaret()` and
  `ZoomRegion._convertExtentsToScreenSpace()` in `js/ui/magnifier.js` are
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
