import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class InvertedCursorPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage({
            title: 'General',
            icon_name: 'preferences-desktop-accessibility-symbolic',
        });
        window.add(page);

        const invertGroup = new Adw.PreferencesGroup({
            title: 'Color Inversion',
            description: 'Render the cursor body in the opposite color of the background.',
        });
        page.add(invertGroup);

        const invertRow = new Adw.SwitchRow({
            title: 'Invert Cursor Color',
            subtitle: 'Dynamically invert pixels behind the cursor body',
        });
        settings.bind('invert-enabled', invertRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        invertGroup.add(invertRow);

        const outlineRow = new Adw.SwitchRow({
            title: 'Keep Dark Outline',
            subtitle: 'Preserve a crisp dark border so the cursor remains visible on mid-gray backgrounds',
        });
        settings.bind('outline-enabled', outlineRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        settings.bind('invert-enabled', outlineRow, 'sensitive', Gio.SettingsBindFlags.GET);
        invertGroup.add(outlineRow);

        const shakeGroup = new Adw.PreferencesGroup({
            title: 'Shake to Enlarge',
            description: 'Temporarily scale up the cursor when shaken rapidly back and forth.',
        });
        page.add(shakeGroup);

        const shakeRow = new Adw.SwitchRow({
            title: 'Enable Shake to Enlarge',
            subtitle: 'Briefly enlarge the pointer when you wiggle the mouse',
        });
        settings.bind('shake-enabled', shakeRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        shakeGroup.add(shakeRow);

        const scaleRow = new Adw.SpinRow({
            title: 'Enlargement Scale',
            subtitle: 'Multiplier applied to the cursor size while shaken',
            digits: 1,
            adjustment: new Gtk.Adjustment({
                lower: 1.5,
                upper: 5.0,
                step_increment: 0.1,
                page_increment: 0.5,
            }),
        });
        settings.bind('shake-scale', scaleRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        settings.bind('shake-enabled', scaleRow, 'sensitive', Gio.SettingsBindFlags.GET);
        shakeGroup.add(scaleRow);

        const thresholdRow = new Adw.SpinRow({
            title: 'Shake Distance Threshold (px)',
            subtitle: 'Lower values trigger enlargement more easily',
            adjustment: new Gtk.Adjustment({
                lower: 80,
                upper: 600,
                step_increment: 20,
                page_increment: 50,
            }),
        });
        settings.bind('shake-threshold', thresholdRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        settings.bind('shake-enabled', thresholdRow, 'sensitive', Gio.SettingsBindFlags.GET);
        shakeGroup.add(thresholdRow);

        const durationRow = new Adw.SpinRow({
            title: 'Hold Duration (ms)',
            subtitle: 'Time before the cursor shrinks back after shaking stops',
            adjustment: new Gtk.Adjustment({
                lower: 200,
                upper: 3000,
                step_increment: 100,
                page_increment: 250,
            }),
        });
        settings.bind('shake-duration', durationRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        settings.bind('shake-enabled', durationRow, 'sensitive', Gio.SettingsBindFlags.GET);
        shakeGroup.add(durationRow);
    }
}
