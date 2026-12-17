/* SPDX-FileCopyrightText: 2020 Łukasz Korbel <corebell.it@gmail.com>
 * SPDX-License-Identifier: GPL-2.0-or-later */
import QtQuick
import QtQuick.Layouts
import QtQml.Models
import QtQuick.Controls as QQC2
import org.kde.kirigami as Kirigami
import org.kde.kcmutils as KCM
import org.kde.plasma.plasmoid
import "PresetTimes.js" as Times

KCM.SimpleKCM {
    id: page
    font: Kirigami.Theme.fixedWidthFont
    property var presets: []
    property bool clock: false
    property bool hoursMinutes: false
    property bool twelveHour: false
    property bool descending: false
    readonly property int presetCount: presetRows.count
    property bool initialized: false
    signal presetsEdited(var values)
    signal orderEdited(bool descending)

    // Move existing model rows rather than reassigning a different preset to
    // each positional delegate while an editable control still has focus.
    ListModel { id: presetRows }

    function rowValues() {
        const values = []
        for (let i = 0; i < presetRows.count; ++i)
            values.push(presetRows.get(i).presetValue)
        return values
    }

    function sorted(values) {
        return Times.sortedPresets(values, clock, descending)
    }

    function syncPresets() {
        if (!initialized) return
        const values = Array.from(presets || [], value => String(value))
        // Our own draft edits must not rebuild or sort the focused delegate.
        if (JSON.stringify(values) === JSON.stringify(rowValues())) return
        presetRows.clear()
        for (const value of sorted(values))
            presetRows.append({presetValue: value})
    }

    function sortRows() {
        const values = sorted(rowValues())
        for (let i = 0; i < values.length; ++i) {
            if (presetRows.get(i).presetValue === values[i]) continue
            for (let j = i + 1; j < presetRows.count; ++j) {
                if (presetRows.get(j).presetValue === values[i]) {
                    presetRows.move(j, i, 1)
                    break
                }
            }
        }
    }

    function publishPresets() {
        // Stage the current order for Plasma's change tracking, without sorting.
        presetsEdited(rowValues())
    }

    function removeDuplicates() {
        const duplicates = Times.duplicatePresetIndices(rowValues(), clock)
        if (!duplicates.length) return
        for (let i = duplicates.length - 1; i >= 0; --i)
            presetRows.remove(duplicates[i])
        publishPresets()
        // The applet owns the dialog, so it survives OK or switching pages.
        Plasmoid.internalAction("chronosPresetNotice").noticeRequested()
    }

    // Plasma calls this before copying the cfg_ properties on Apply and OK.
    function saveConfig() {
        if (visible) finishTarget.forceActiveFocus()
        removeDuplicates()
        sortRows()
        // Also publish when only the sort direction has changed.
        publishPresets()
    }

    function sortAndClean() {
        finishTarget.forceActiveFocus()
        removeDuplicates()
        sortRows()
    }

    function valueOf(rawValue) {
        if (!clock) return Times.validMinutes(rawValue) || 1
        const value = Times.validClock(rawValue)
        return value ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : 0
    }

    function setValue(index, value) {
        if (index < 0 || index >= presetRows.count) return
        const encoded = clock ? Times.clockText(value) : String(value)
        if (presetRows.get(index).presetValue === encoded) return
        presetRows.setProperty(index, "presetValue", encoded)
        publishPresets()
    }

    function addPreset() {
        presetRows.append({presetValue: clock ? "08:00" : "15"})
        publishPresets()
    }

    function removePreset(index) {
        if (index < 0 || index >= presetRows.count) return
        presetRows.remove(index)
        publishPresets()
    }

    Component.onCompleted: {
        initialized = true
        syncPresets()
    }
    onPresetsChanged: syncPresets()
    onDescendingChanged: if (initialized) Qt.callLater(page.sortRows)
    // Also restore sorted order when a cached settings page is reopened.
    onVisibleChanged: if (initialized && visible) Qt.callLater(page.sortRows)

    actions: [
        Kirigami.Action {
            id: presetCountAction
            text: i18np("%1 preset configured", "%1 presets configured", page.presetCount)
            displayHint: Kirigami.DisplayHint.KeepVisible
            displayComponent: QQC2.Label {
                font: Kirigami.Theme.fixedWidthFont
                text: presetCountAction.text
                opacity: 0.7
            }
        },
        Kirigami.Action {
            icon.name: "list-add"
            text: i18n("Add preset")
            displayHint: Kirigami.DisplayHint.KeepVisible
            onTriggered: page.addPreset()
        }
    ]

    headerPaddingEnabled: true
    header: ColumnLayout {
        spacing: Kirigami.Units.smallSpacing

        Kirigami.Separator {
            Layout.fillWidth: true
        }
        RowLayout {
            Layout.fillWidth: true
            QQC2.Label {
                text: i18n("Popup menu order:")
                font: Kirigami.Theme.fixedWidthFont
            }
            QQC2.ComboBox {
                font: Kirigami.Theme.fixedWidthFont
                Accessible.name: i18n("Popup menu order")
                model: page.clock
                    ? [i18n("Time (early to late)"), i18n("Time (late to early)")]
                    : [i18n("Delay (low to high)"), i18n("Delay (high to low)")]
                currentIndex: page.descending ? 1 : 0
                onActivated: index => page.orderEdited(index === 1)
            }
            QQC2.Button {
                font: Kirigami.Theme.fixedWidthFont
                text: i18n("Sort")
                onClicked: Qt.callLater(page.sortAndClean)
            }
            Item { Layout.fillWidth: true }
        }
        QQC2.Label {
            Layout.fillWidth: true
            font: Kirigami.Theme.fixedWidthFont
            text: i18n("If entry edits change order, hit sort to preview items in correct order.")
            wrapMode: Text.WordWrap
            opacity: 0.7
        }
    }

    // A neutral focus target for explicit commits (Enter, Sort and Apply).
    Item { id: finishTarget; parent: page; width: 0; height: 0 }

    ColumnLayout {
        spacing: Kirigami.Units.smallSpacing

        QQC2.Label {
            visible: page.presetCount === 0
            text: "No presets configured. Custom… remains available in the menu."
            wrapMode: Text.WordWrap
            Layout.fillWidth: true
        }

        Repeater {
            model: presetRows
            delegate: QQC2.Frame {
                id: card
                required property int index
                required property string presetValue
                readonly property int totalMinutes: page.valueOf(presetValue)
                readonly property bool splitDuration: !page.clock && page.hoursMinutes && totalMinutes <= 5999
                Layout.fillWidth: true

                contentItem: RowLayout {
                    QQC2.Label {
                        text: String(card.index + 1) + "."
                    }
                    QQC2.Label {
                        text: page.clock ? "Time:" : "Delay:"
                    }
                    PaddedSpinBox {
                        onEditingAccepted: finishTarget.forceActiveFocus()
                        visible: !page.clock && !page.hoursMinutes
                        from: 1
                        to: 525600
                        minimumDigits: 1
                        value: card.totalMinutes
                        onValueModified: page.setValue(card.index, value)
                    }
                    QQC2.Label {
                        visible: !page.clock && !page.hoursMinutes
                        text: "min"
                    }
                    RowLayout {
                        visible: card.splitDuration
                        PaddedSpinBox {
                            onEditingAccepted: finishTarget.forceActiveFocus()
                            from: 0
                            to: 99
                            value: Math.floor(card.totalMinutes / 60)
                            onValueModified: page.setValue(card.index, Math.max(1, value * 60 + card.totalMinutes % 60))
                            Accessible.name: i18n("Hours")
                        }
                        QQC2.Label { text: "h" }
                        PaddedSpinBox {
                            onEditingAccepted: finishTarget.forceActiveFocus()
                            from: 0
                            to: 59
                            value: card.totalMinutes % 60
                            onValueModified: page.setValue(card.index, Math.max(1, Math.floor(card.totalMinutes / 60) * 60 + value))
                            Accessible.name: i18n("Minutes")
                        }
                        QQC2.Label { text: "m" }
                    }
                    QQC2.Label {
                        visible: !page.clock && page.hoursMinutes && !card.splitDuration
                        text: Times.formatTimer(card.totalMinutes * 60, "never", "hours-minutes") + i18n(" (edit in Minutes mode)")
                        wrapMode: Text.WordWrap
                        Layout.fillWidth: visible
                    }
                    RowLayout {
                        visible: page.clock
                        PaddedSpinBox {
                            onEditingAccepted: finishTarget.forceActiveFocus()
                            from: page.twelveHour ? 1 : 0
                            to: page.twelveHour ? 12 : 23
                            value: Times.displayHour(Math.floor(card.totalMinutes / 60), page.twelveHour)
                            minimumDigits: page.twelveHour ? 1 : 2
                            onValueModified: {
                                const current = card.totalMinutes
                                const hour = Times.storageHour(value, page.twelveHour, current >= 720)
                                page.setValue(card.index, hour * 60 + current % 60)
                            }
                            Accessible.name: i18n("Hours")
                        }
                        QQC2.Label { text: ":" }
                        PaddedSpinBox {
                            onEditingAccepted: finishTarget.forceActiveFocus()
                            from: 0
                            to: 59
                            value: card.totalMinutes % 60
                            onValueModified: page.setValue(card.index, Math.floor(card.totalMinutes / 60) * 60 + value)
                            Accessible.name: i18n("Minutes")
                        }
                        QQC2.ComboBox {
                            visible: page.twelveHour
                            model: ["am", "pm"]
                            currentIndex: card.totalMinutes >= 720 ? 1 : 0
                            onActivated: index => {
                                const current = card.totalMinutes
                                page.setValue(card.index, current % 720 + index * 720)
                            }
                            Accessible.name: i18n("am/pm")
                        }
                    }
                    Item { Layout.fillWidth: true }
                    QQC2.ToolButton {
                        icon.name: "edit-delete"
                        onClicked: page.removePreset(card.index)
                        QQC2.ToolTip.text: "Remove preset"
                        QQC2.ToolTip.visible: hovered
                        Accessible.name: "Remove preset"
                    }
                }
            }
        }
    }
}
