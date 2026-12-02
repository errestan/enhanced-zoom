// SPDX-FileCopyrightText: 2026 Lee
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Log what an application reports over AT-SPI each time the text caret moves.
// Run on the host (not in a toolbox):  gjs -m tools/caret-probe.js [app]
// Only events from applications whose name contains [app] (default: Firefox)
// are shown, so the terminal running the probe is ignored. Stop with Ctrl+C.

import Atspi from 'gi://Atspi?version=2.0';
import GLib from 'gi://GLib';

const filter = (ARGV[0] ?? 'Firefox').toLowerCase();
const show = s => JSON.stringify(s);
const rect = r => r ? `(${r.x},${r.y} ${r.width}x${r.height})` : 'null';

/**
 * @param {Atspi.Text} text the text interface
 * @param {number} offset the character offset
 * @returns {string}
 */
function charInfo(text, offset) {
    if (offset < 0)
        return `  [${offset}] -`;
    let ext;
    try {
        ext = rect(text.get_character_extents(offset, Atspi.CoordType.WINDOW));
    } catch (e) {
        ext = `error: ${e.message}`;
    }
    const ch = text.get_string_at_offset(offset, Atspi.TextGranularity.CHAR).content;
    return `  [${offset}] ${show(ch).padEnd(6)} ${ext}`;
}

const listener = Atspi.EventListener.new(event => {
    const src = event.source;
    const text = src.get_text_iface?.();
    if (!text)
        return;

    const app = src.get_application()?.get_name() ?? '?';
    if (!app.toLowerCase().includes(filter))
        return;

    const offset = text.get_caret_offset();
    const count = text.get_character_count();
    const states = src.get_state_set();
    const multi = states.contains(Atspi.StateType.MULTI_LINE) ? 'multi' : 'single';
    const line = text.get_string_at_offset(offset, Atspi.TextGranularity.LINE);

    print(`\n${app} ${src.get_role_name()} ${multi}-line  caret=${offset}/${count}  event.detail1=${event.detail1}`);
    print(`  line [${line.start_offset}-${line.end_offset}] ${show(line.content)}`);
    const flags = acc => {
        const s = acc.get_state_set();
        return `${acc.get_role_name()}${s.contains(Atspi.StateType.FOCUSED) ? ' FOCUSED' : ''}${s.contains(Atspi.StateType.EDITABLE) ? ' EDITABLE' : ''}`;
    };
    const parent = src.get_parent();
    print(`  states: ${flags(src)}  |  parent: ${parent ? flags(parent) : '-'}`);
    const chain = [];
    for (let iter = parent; iter && iter.get_role() !== Atspi.Role.APPLICATION; iter = iter.get_parent()) {
        const active = iter.get_state_set().contains(Atspi.StateType.ACTIVE);
        chain.push(`${iter.get_role_name()}${active ? ' ACTIVE' : ''}`);
    }
    print(`  ancestors: ${chain.join(' > ')}`);

    // Compare coordinate types: on Wayland SCREEN usually equals WINDOW
    let top = src;
    for (let iter = parent; iter && iter.get_role() !== Atspi.Role.APPLICATION; iter = iter.get_parent())
        top = iter;
    const compRect = (acc, type) => {
        try {
            return rect(acc.get_component_iface()?.get_extents(type));
        } catch (e) {
            return `error: ${e.message}`;
        }
    };
    let caretScreen;
    try {
        caretScreen = rect(text.get_character_extents(offset, Atspi.CoordType.SCREEN));
    } catch (e) {
        caretScreen = `error: ${e.message}`;
    }
    print(`  caret SCREEN ${caretScreen}  |  ${top.get_role_name()} WINDOW ${compRect(top, Atspi.CoordType.WINDOW)} SCREEN ${compRect(top, Atspi.CoordType.SCREEN)}`);
    for (const o of [offset - 2, offset - 1, offset, offset + 1])
        print(`${o === offset ? '>' : ' '}${charInfo(text, o).slice(1)}`);
});

Atspi.init();
listener.register('object:text-caret-moved');
print('Listening for caret moves. Press Ctrl+C to stop.');
new GLib.MainLoop(null, false).run();
