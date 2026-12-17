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
    property bool cfg_showLargeClockFace: false
    property bool cfg_pinClockFaceOnActivation: false
    property string cfg_clockFaceColour: ""

    ColumnLayout {
        spacing: Kirigami.Units.smallSpacing

        QQC2.CheckBox {
            text: i18n("Show large clock face on activation")
            checked: page.cfg_showLargeClockFace
            onToggled: page.cfg_showLargeClockFace = checked
            Layout.alignment: Qt.AlignLeft
            Layout.bottomMargin: Kirigami.Units.gridUnit
        }
        QQC2.CheckBox {
            text: i18n("Clock face pinned on creation of new timer")
            checked: page.cfg_pinClockFaceOnActivation
            onToggled: page.cfg_pinClockFaceOnActivation = checked
            Layout.alignment: Qt.AlignLeft
            Layout.bottomMargin: Kirigami.Units.gridUnit
        }
        QQC2.Label {
            text: i18n("Clock display colour:")
            Layout.alignment: Qt.AlignLeft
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
                color: page.cfg_clockFaceColour || Kirigami.Theme.textColor
                border.color: Kirigami.Theme.disabledTextColor
                border.width: 1
            }
            QQC2.Button {
                text: i18n("Use theme default.")
                enabled: page.cfg_clockFaceColour !== ""
                onClicked: page.cfg_clockFaceColour = ""
            }
        }
    }

    Dialogs.ColorDialog {
        id: colourDialog
        title: i18n("Clock display colour")
        onAccepted: page.cfg_clockFaceColour = selectedColor.toString()
    }
}
