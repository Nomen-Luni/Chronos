/* SPDX-License-Identifier: GPL-3.0-or-later */
import QtQuick

PresetSettings {
    property bool cfg_timePresetsDescending: false
    descending: cfg_timePresetsDescending
    onOrderEdited: value => cfg_timePresetsDescending = value
    property var cfg_timePresets: []
    property string cfg_timeDisplayFormat: "12"
    twelveHour: cfg_timeDisplayFormat === "12"
    presets: cfg_timePresets
    clock: true
    onPresetsEdited: values => cfg_timePresets = values
}
