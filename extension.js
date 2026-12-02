// SPDX-FileCopyrightText: 2026 Lee
// SPDX-License-Identifier: GPL-2.0-or-later
//
// updateCaret() and convertExtentsToScreenSpace() are adapted from
// ZoomRegion._updateCaret() and ZoomRegion._convertExtentsToScreenSpace() in
// GNOME Shell's js/ui/magnifier.js (GPL-2.0-or-later).

import Atspi from 'gi://Atspi';
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import {Extension, InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

/**
 * Return the extents of the caret, falling back to the trailing edge of the
 * previous character when the caret is after the last character. Firefox and
 * Chromium report an empty 0x0 rectangle there, which the magnifier ignores.
 *
 * @param {Atspi.Text} text the text interface of the focused accessible
 * @returns {Atspi.Rect|null}
 */
function getCaretExtents(text) {
    const offset = text.get_caret_offset();
    let extents = null;
    try {
        extents = text.get_character_extents(offset, Atspi.CoordType.WINDOW);
    } catch {
        // Some toolkits refuse an offset equal to the text length
    }

    if (extents?.height > 0 || offset <= 0)
        return extents;

    const prev = text.get_character_extents(offset - 1, Atspi.CoordType.WINDOW);
    if (prev.width === 0 && prev.height === 0)
        return extents;

    // After a trailing newline the caret is at the start of a new, empty line:
    // one line below the newline, level with the start of the line above.
    const prevChar = text.get_string_at_offset(offset - 1,
        Atspi.TextGranularity.CHAR).content;
    if (prevChar === '\n') {
        const line = text.get_string_at_offset(offset - 1,
            Atspi.TextGranularity.LINE);
        const lineStart = text.get_character_extents(line.start_offset,
            Atspi.CoordType.WINDOW);
        return new Atspi.Rect({
            x: lineStart.height > 0 ? lineStart.x : prev.x,
            y: prev.y + prev.height,
            width: 0,
            height: prev.height,
        });
    }

    return new Atspi.Rect({
        x: prev.x + prev.width,
        y: prev.y,
        width: 0,
        height: prev.height,
    });
}

// GNOME Shell only accepts FRAME, DIALOG and WINDOW. GTK 3 message dialogs,
// such as gnome-ssh-askpass, have the ALERT role.
const WINDOW_ROLES = new Set([
    Atspi.Role.FRAME,
    Atspi.Role.DIALOG,
    Atspi.Role.WINDOW,
    Atspi.Role.ALERT,
]);

/**
 * Replacement for ZoomRegion._convertExtentsToScreenSpace(). Identical to
 * GNOME Shell 51, except that it also accepts the window roles missing there.
 *
 * @param {Atspi.Accessible} accessible the accessible to check for focus
 * @param {Atspi.Rect} extents the extents in window coordinates
 * @returns {Atspi.Rect|null}
 */
function convertExtentsToScreenSpace(accessible, extents) {
    try {
        let app = null;
        let parentWindow = null;
        let iter = accessible;
        while (iter) {
            if (iter.get_role() === Atspi.Role.APPLICATION) {
                app = iter;
                break;
            } else if (WINDOW_ROLES.has(iter.get_role())) {
                parentWindow = iter;
            }
            iter = iter.get_parent();
        }

        // Shell events are already in screen space
        if (app && app.get_name() === 'gnome-shell')
            return extents;

        // Only events from the focused widget of the focused window
        const windowActive = parentWindow &&
            parentWindow.get_state_set().contains(Atspi.StateType.ACTIVE);
        const accessibleFocused =
            accessible.get_state_set().contains(Atspi.StateType.FOCUSED);
        if (!windowActive || !accessibleFocused)
            return null;
    } catch (e) {
        throw new Error(`Failed to validate parent window: ${e}`);
    }

    const {focusWindow} = global.display;
    if (!focusWindow)
        return null;

    const windowRect = focusWindow.get_client_content_rect();
    const scaleFactor = St.ThemeContext.get_for_stage(global.stage).scale_factor;
    return new Atspi.Rect({
        x: windowRect.x + (scaleFactor * extents.x),
        y: windowRect.y + (scaleFactor * extents.y),
        width: scaleFactor * extents.width,
        height: scaleFactor * extents.height,
    });
}

/**
 * Return the accessible to check for keyboard focus. In rich-text editors
 * (contenteditable), Firefox sends caret events from the paragraph holding the
 * caret, but only the editor itself is focused, so the magnifier would drop
 * every event. Use the nearest focused, editable ancestor in that case.
 *
 * @param {Atspi.Accessible} source the source of the text-caret-moved event
 * @returns {Atspi.Accessible}
 */
function getFocusTarget(source) {
    if (source.get_state_set().contains(Atspi.StateType.FOCUSED))
        return source;

    for (let iter = source.get_parent(); iter; iter = iter.get_parent()) {
        const role = iter.get_role();
        if (role === Atspi.Role.APPLICATION || WINDOW_ROLES.has(role))
            break;

        const states = iter.get_state_set();
        if (states.contains(Atspi.StateType.FOCUSED)) {
            return states.contains(Atspi.StateType.EDITABLE)
                ? iter : source;
        }
    }
    return source;
}

/**
 * Replacement for ZoomRegion._updateCaret(). Identical to GNOME Shell 51,
 * except that it uses getCaretExtents(), getFocusTarget() and
 * convertExtentsToScreenSpace().
 *
 * @param {object} region the ZoomRegion
 * @param {Atspi.Event} event the text-caret-moved event
 * @param {object} logger the extension's logger
 */
function updateCaret(region, event, logger) {
    const text = event.source.get_text_iface();
    if (!text)
        return;

    let extents;
    try {
        extents = getCaretExtents(text);
        if (!extents)
            return;
        extents = convertExtentsToScreenSpace(
            getFocusTarget(event.source), extents);
        if (!extents)
            return;
    } catch (e) {
        logger.warn(`Failed to read extents of text caret: ${e.message}`);
        return;
    }

    if (extents.width === 0 && extents.height === 0)
        return;

    if (region._xCaret !== extents.x || region._yCaret !== extents.y) {
        [region._xCaret, region._yCaret] = [extents.x, extents.y];
        region._centerFromCaretPosition();
    }
}

/**
 * ZoomRegion._connectSignals() binds _updateCaret when zoom is turned on,
 * which can happen before the extension is enabled. Reconnect active regions
 * so they call the current method.
 *
 * @param {object[]} regions the magnifier's zoom regions
 */
function reconnectRegions(regions) {
    for (const region of regions) {
        if (region._signalConnections) {
            region._disconnectSignals();
            region._connectSignals();
        }
    }
}

export default class EnhancedZoom extends Extension {
    enable() {
        const regions = Main.magnifier.getZoomRegions();
        if (regions.length === 0) {
            this.getLogger().warn('No zoom region found, caret fix not applied');
            return;
        }

        // ZoomRegion is not exported, so reach its prototype through an instance
        const logger = this.getLogger();
        this._injectionManager = new InjectionManager();
        this._injectionManager.overrideMethod(Object.getPrototypeOf(regions[0]),
            '_updateCaret', () => function (_caller, event) {
                // eslint-disable-next-line no-invalid-this
                updateCaret(this, event, logger);
            });
        reconnectRegions(regions);

        global.stage.connectObject('notify::key-focus',
            () => this._trackKeyFocus(), this);
        this._trackKeyFocus();
    }

    disable() {
        if (!this._injectionManager)
            return;

        global.stage.disconnectObject(this);
        this._untrackText();

        this._injectionManager.clear();
        this._injectionManager = null;
        reconnectRegions(Main.magnifier.getZoomRegions());
    }

    _untrackText() {
        this._text?.disconnectObject(this);
        this._text = null;
    }

    _trackKeyFocus() {
        this._untrackText();

        const focus = global.stage.key_focus;
        if (!(focus instanceof Clutter.Text))
            return;

        this._text = focus;
        focus.connectObject(
            'notify::text', () => this._emitCaretMoved(focus),
            'destroy', () => (this._text = null),
            this);
    }

    // ClutterText keeps its cursor position at -1 while typing at the end of
    // the text, so it sends no caret event (mutter#3963). Send one for it.
    _emitCaretMoved(text) {
        if (text.get_cursor_visible() && text.cursor_position === -1) {
            text.get_accessible()?.emit('text-caret-moved',
                text.get_buffer().get_length());
        }
    }
}
