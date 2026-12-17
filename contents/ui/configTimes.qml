/* SPDX-License-Identifier: GPL-3.0-or-later */
import QtQuick

PresetSettings {
    property bool cfg_countdownPresetsDescending: false
    descending: cfg_countdownPresetsDescending
    onOrderEdited: value => cfg_countdownPresetsDescending = value
    property var cfg_countdownPresets: []
    property string cfg_countdownDisplayFormat: "minutes"
    hoursMinutes: cfg_countdownDisplayFormat === "hours-minutes"
    presets: cfg_countdownPresets
    clock: false
    onPresetsEdited: values => cfg_countdownPresets = values
}
