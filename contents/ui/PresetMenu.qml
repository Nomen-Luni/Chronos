/* SPDX-License-Identifier: GPL-3.0-or-later */
import QtQuick
import QtQml.Models
import org.kde.plasma.extras as PlasmaExtras
import "PresetTimes.js" as Times

// The four scheduling submenus share this definition.
PlasmaExtras.Menu {
    id: menu
    required property var presets
    property bool clock: false
    required property font menuFont
    property string countdownDisplayFormat: "minutes"
    property string timeDisplayFormat: "12"
    signal presetSelected(var value)
    signal customSelected()

    // Rebuild the ordered entries together so Custom always comes last.
    readonly property var entries: {
        const items = Array.from(presets || []).map(value => ({ kind: "preset", value: clock ? Times.validClock(value) : Times.validMinutes(value) }))
        const labels = Times.padPresets(items.map(item => item.value
            ? (clock ? Times.formatClock(item.value, timeDisplayFormat)
                     : Times.formatTimer(item.value * 60, "never", countdownDisplayFormat))
            : "Invalid preset"))
        items.forEach((item, index) => item.label = labels[index])
        if (items.length > 0) items.push({ kind: "separator" })
        items.push({ kind: "custom" })
        return items
    }

    property Instantiator menuItems: Instantiator {
        model: menu.entries
        delegate: PlasmaExtras.MenuItem {
            id: entry
            required property var modelData
            property Binding fixedFontBinding: Binding {
                target: entry.action
                property: "font"
                value: menu.menuFont
            }
            separator: modelData.kind === "separator"
            text: modelData.kind === "custom" ? "Custom…"
                : modelData.kind === "preset" ? modelData.label : ""
            enabled: modelData.kind === "custom" || (modelData.kind === "preset" && Boolean(modelData.value))
            onClicked: {
                if (modelData.kind === "custom") menu.customSelected()
                else if (modelData.kind === "preset" && Boolean(modelData.value)) menu.presetSelected(modelData.value)
            }
        }
        onObjectAdded: (index, object) => menu.addMenuItem(object, null)
        onObjectRemoved: (index, object) => menu.removeMenuItem(object)
    }
}
