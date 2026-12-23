/* SPDX-FileCopyrightText: 2016 Michael Abrahams <miabraha@gmail.com>
 * SPDX-License-Identifier: GPL-3.0-or-later */
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as QQC2
import org.kde.kirigami as Kirigami
import "PresetTimes.js" as Times

QQC2.ApplicationWindow {
    id: dialog
    font: Kirigami.Theme.fixedWidthFont
    property string mode: "timer"
    property string timeDisplayFormat: "12"
    readonly property bool twelveHour: timeDisplayFormat === "12"
    readonly property bool isAlarm: mode === "alarm-clock" || mode === "alarm-timer"
    readonly property bool isSleep: mode === "sleep-clock" || mode === "sleep-timer"
    readonly property bool isRelative: mode === "timer" || mode === "alarm-timer" || mode === "sleep-timer"
    property string defaultAlarmBehaviour: "both"
    property string alarmBehaviour: "both"
    readonly property bool showMessage: isAlarm && alarmBehaviour !== "sound"
    signal submitted(string mode, double deadline, string message, string behaviour)

    visible: false
    flags: Qt.Dialog
    title: (isAlarm ? "Alarm" : isSleep ? "Sleep" : "Shutdown") + (isRelative ? " (countdown)" : " (time)")
    width: Kirigami.Units.gridUnit * 20
    height: form.implicitHeight + Kirigami.Units.largeSpacing * 2
    minimumWidth: Kirigami.Units.gridUnit * 20
    minimumHeight: form.implicitHeight + Kirigami.Units.largeSpacing * 2

    function openFor(selectedMode) {
        mode = selectedMode
        const next = new Date(Date.now() + 60000)
        hourBox.value = Times.displayHour(next.getHours(), twelveHour)
        periodBox.currentIndex = next.getHours() >= 12 ? 1 : 0
        minuteBox.value = next.getMinutes()
        durationBox.value = 15
        alarmBehaviour = defaultAlarmBehaviour
        messageBox.text = ""
        show()
        requestActivate()
    }

    function submit() {
        const now = Date.now()
        const target = isRelative ? now + durationBox.value * 60000
            : Times.clockDeadline(Times.clockText(Times.storageHour(hourBox.value, twelveHour, periodBox.currentIndex === 1) * 60 + minuteBox.value), now)
        const selectedMode = mode
        const message = showMessage ? messageBox.text : ""
        close()
        submitted(selectedMode, target, message, alarmBehaviour)
    }

    ColumnLayout {
        id: form
        anchors.fill: parent
        anchors.margins: Kirigami.Units.largeSpacing

        QQC2.Label {
            text: dialog.isAlarm ? "Alarm time" : dialog.isSleep ? "Sleep time" : "Shutdown time"
            visible: !dialog.isRelative
        }
        RowLayout {
            visible: !dialog.isRelative
            PaddedSpinBox {
                id: hourBox
                from: dialog.twelveHour ? 1 : 0
                to: dialog.twelveHour ? 12 : 23
                minimumDigits: dialog.twelveHour ? 1 : 2
                Accessible.name: i18n("Hours")
            }
            QQC2.Label { text: ":" }
            PaddedSpinBox {
                id: minuteBox
                from: 0
                to: 59
                Accessible.name: i18n("Minutes")
            }
            QQC2.ComboBox {
                id: periodBox
                visible: dialog.twelveHour
                model: ["am", "pm"]
                Layout.fillWidth: false
                Layout.preferredWidth: Kirigami.Units.gridUnit * 4
                Accessible.name: i18n("am/pm")
            }
        }
        QQC2.Label {
            text: "Delay (minutes)"
            visible: dialog.isRelative
        }
        PaddedSpinBox {
            id: durationBox
            visible: dialog.isRelative
            from: 1
            to: 525600
            minimumDigits: 1
            Layout.fillWidth: true
        }
        QQC2.Label {
            text: i18n("Alarm behaviour:")
            visible: dialog.isAlarm
            Layout.topMargin: Kirigami.Units.gridUnit
        }
        AlarmBehaviourCombo {
            visible: dialog.isAlarm
            behaviour: dialog.alarmBehaviour
            Layout.alignment: Qt.AlignLeft
            onActivated: dialog.alarmBehaviour = currentValue
        }
        QQC2.Label {
            text: "Message"
            visible: dialog.showMessage
            Layout.topMargin: Kirigami.Units.gridUnit
        }
        QQC2.TextField {
            id: messageBox
            visible: dialog.showMessage
            Layout.fillWidth: true
            placeholderText: "Alarm"
        }
        RowLayout {
            Layout.alignment: Qt.AlignRight
            QQC2.Button {
                text: "Cancel"
                onClicked: dialog.close()
            }
            QQC2.Button {
                id: setButton
                text: "Set"
                onClicked: {
                    setButton.forceActiveFocus()
                    dialog.submit()
                }
            }
        }
    }
}
