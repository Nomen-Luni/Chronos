/* SPDX-License-Identifier: GPL-3.0-or-later */
import QtQuick
import QtQuick.Controls as QQC2

QQC2.ComboBox {
    property string behaviour: "both"
    Accessible.name: i18n("Alarm behaviour")
    textRole: "text"
    valueRole: "value"
    model: [
        {text: i18n("Notification and sound"), value: "both"},
        {text: i18n("Notification only"), value: "notification"},
        {text: i18n("Sound only"), value: "sound"}
    ]
    currentIndex: behaviour === "notification" ? 1 : behaviour === "sound" ? 2 : 0
}
