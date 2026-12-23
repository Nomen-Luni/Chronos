/* SPDX-License-Identifier: GPL-3.0-or-later */
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as QQC2
import QtQuick.Dialogs as Dialogs
import org.kde.kirigami as Kirigami
import org.kde.kcmutils as KCM

KCM.SimpleKCM {
    id: page
    font: Kirigami.Theme.fixedWidthFont
    property string cfg_timeDisplayFormat: "12"
    property string cfg_countdownDisplayFormat: "minutes"
    property string cfg_countdownSecondsDisplay: "last-minute"
    property string cfg_defaultScreenSleep: "remember"
    property int cfg_displaySleepDelay: 1000
    property string cfg_taskbarIconColour: ""

    ColumnLayout {
        spacing: Kirigami.Units.smallSpacing

        QQC2.Label {
            text: i18n("Time display format:")
            Layout.alignment: Qt.AlignLeft
        }
        QQC2.ComboBox {
            Layout.alignment: Qt.AlignLeft
            Accessible.name: i18n("Time display format")
            textRole: "text"
            valueRole: "value"
            model: [
                {text: i18n("24 hour"), value: "24"},
                {text: i18n("12 hour"), value: "12"}
            ]
            currentIndex: page.cfg_timeDisplayFormat === "12" ? 1 : 0
            onActivated: page.cfg_timeDisplayFormat = currentValue
        }
        QQC2.Label {
            text: i18n("Countdown display format:")
            Layout.alignment: Qt.AlignLeft
            Layout.topMargin: Kirigami.Units.gridUnit
        }
        QQC2.ComboBox {
            Layout.alignment: Qt.AlignLeft
            Accessible.name: i18n("Countdown display format")
            textRole: "text"
            valueRole: "value"
            model: [
                {text: i18n("Hours and minutes"), value: "hours-minutes"},
                {text: i18n("Minutes"), value: "minutes"}
            ]
            currentIndex: page.cfg_countdownDisplayFormat === "hours-minutes" ? 0 : 1
            onActivated: page.cfg_countdownDisplayFormat = currentValue
        }
        QQC2.Label {
            text: i18n("Display seconds for countdowns:")
            Layout.alignment: Qt.AlignLeft
            Layout.topMargin: Kirigami.Units.gridUnit
        }
        QQC2.ComboBox {
            Layout.alignment: Qt.AlignLeft
            Accessible.name: i18n("Display seconds for countdowns")
            textRole: "text"
            valueRole: "value"
            model: [
                {text: i18n("Always"), value: "always"},
                {text: i18n("Never"), value: "never"},
                {text: i18n("When <1 minute remains"), value: "last-minute"}
            ]
            currentIndex: page.cfg_countdownSecondsDisplay === "always" ? 0 : page.cfg_countdownSecondsDisplay === "never" ? 1 : 2
            onActivated: page.cfg_countdownSecondsDisplay = currentValue
        }
        QQC2.Label {
            text: i18n("Sleep display on activation - default value:")
            Layout.alignment: Qt.AlignLeft
            Layout.topMargin: Kirigami.Units.gridUnit
        }
        QQC2.ComboBox {
            Layout.alignment: Qt.AlignLeft
            Accessible.name: i18n("Sleep display on activation - default value")
            textRole: "text"
            valueRole: "value"
            model: [
                {text: i18n("Remember last"), value: "remember"},
                {text: i18n("Sleep (checked)"), value: "yes"},
                {text: i18n("Do not sleep (unchecked)"), value: "no"}
            ]
            currentIndex: page.cfg_defaultScreenSleep === "yes" ? 1 : page.cfg_defaultScreenSleep === "no" ? 2 : 0
            onActivated: page.cfg_defaultScreenSleep = currentValue
        }
        QQC2.Label {
            text: i18n("This is the value the checkbox will have when Plasma starts")
            wrapMode: Text.WordWrap
            Layout.fillWidth: true
            Layout.alignment: Qt.AlignLeft
            opacity: 0.7
        }
        QQC2.Label {
            text: i18n("Delay before initiating display sleep:")
            Layout.alignment: Qt.AlignLeft
            Layout.topMargin: Kirigami.Units.gridUnit
        }
        RowLayout {
            Layout.alignment: Qt.AlignLeft
            QQC2.SpinBox {
                Accessible.name: i18n("Delay before initiating display sleep")
                from: 0
                to: 10000
                stepSize: 100
                editable: true
                value: page.cfg_displaySleepDelay
                onValueModified: page.cfg_displaySleepDelay = value
            }
            QQC2.Label { text: i18n("ms") }
        }
        QQC2.Label {
            text: i18n("Delay to avoid user input action interrupting display sleep")
            wrapMode: Text.WordWrap
            Layout.fillWidth: true
            Layout.alignment: Qt.AlignLeft
            opacity: 0.7
        }
        QQC2.Label {
            text: i18n("Taskbar icon and time colour:")
            Layout.alignment: Qt.AlignLeft
            Layout.topMargin: Kirigami.Units.gridUnit
        }
        RowLayout {
            Layout.alignment: Qt.AlignLeft
            QQC2.Button {
                text: i18n("Choose...")
                onClicked: {
                    colourDialog.selectedColor = colourSwatch.color
                    colourDialog.open()
                }
            }
            Rectangle {
                id: colourSwatch
                Layout.preferredWidth: Kirigami.Units.gridUnit * 2
                Layout.preferredHeight: Kirigami.Units.gridUnit
                color: page.cfg_taskbarIconColour || Kirigami.Theme.textColor
                border.color: Kirigami.Theme.disabledTextColor
                border.width: 1
            }
            QQC2.Button {
                text: i18n("Use theme default.")
                enabled: page.cfg_taskbarIconColour !== ""
                onClicked: page.cfg_taskbarIconColour = ""
            }
        }
    }

    Dialogs.ColorDialog {
        id: colourDialog
        title: i18n("Taskbar icon and time colour")
        onAccepted: page.cfg_taskbarIconColour = selectedColor.toString()
    }
}
