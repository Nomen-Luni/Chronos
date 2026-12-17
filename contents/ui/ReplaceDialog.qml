/* SPDX-License-Identifier: GPL-3.0-or-later */
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as QQC2
import org.kde.kirigami as Kirigami

QQC2.ApplicationWindow {
    id: dialog
    font: Kirigami.Theme.fixedWidthFont
    property string newMode
    property double newDeadline
    property string newMessage
    property string newBehaviour
    property string newSound
    property string expectedMode
    property double expectedDeadline
    signal confirmed(string mode, double deadline, string message, string expectedMode, double expectedDeadline, string behaviour, string sound)

    visible: false
    flags: Qt.Dialog
    title: "Replace timer?"
    width: Kirigami.Units.gridUnit * 21
    height: form.implicitHeight + Kirigami.Units.largeSpacing * 2

    function openFor(mode, deadline, message, oldMode, oldDeadline, behaviour, sound) {
        newMode = mode
        newDeadline = deadline
        newMessage = message
        newBehaviour = behaviour
        newSound = sound
        expectedMode = oldMode
        expectedDeadline = oldDeadline
        show()
        requestActivate()
    }

    ColumnLayout {
        id: form
        anchors.fill: parent
        anchors.margins: Kirigami.Units.largeSpacing
        QQC2.Label {
            text: "Replace the active timer with the new one?"
            wrapMode: Text.WordWrap
            Layout.fillWidth: true
        }
        RowLayout {
            Layout.alignment: Qt.AlignRight
            QQC2.Button {
                text: "Cancel"
                onClicked: dialog.close()
            }
            QQC2.Button {
                text: "Replace"
                onClicked: {
                    dialog.close()
                    dialog.confirmed(dialog.newMode, dialog.newDeadline, dialog.newMessage,
                                     dialog.expectedMode, dialog.expectedDeadline, dialog.newBehaviour, dialog.newSound)
                }
            }
        }
    }
}
