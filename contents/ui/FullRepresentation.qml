/* SPDX-License-Identifier: GPL-3.0-or-later */
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as QQC2
import org.kde.kirigami as Kirigami
import org.kde.plasma.components as PlasmaComponents

Item {
    id: face
    required property string displayTime
    required property string modeLabel
    required property string displayColour
    required property bool pinned
    signal pinToggled()

    Layout.preferredWidth: Kirigami.Units.gridUnit * 20
    Layout.preferredHeight: Kirigami.Units.gridUnit * 8
    Layout.minimumWidth: Kirigami.Units.gridUnit * 12
    // Keep the original popup height even if Plasma remembers a resized height.
    Layout.minimumHeight: Layout.preferredHeight
    Layout.maximumHeight: Layout.preferredHeight

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: Kirigami.Units.largeSpacing
        spacing: Kirigami.Units.smallSpacing

        Rectangle {
            Layout.fillWidth: true
            Layout.fillHeight: true
            radius: 10
            color: Qt.rgba(Kirigami.Theme.textColor.r, Kirigami.Theme.textColor.g, Kirigami.Theme.textColor.b, 0.06)
            border.width: 1
            border.color: Qt.rgba(Kirigami.Theme.textColor.r, Kirigami.Theme.textColor.g, Kirigami.Theme.textColor.b, 0.12)

            PlasmaComponents.Label {
                anchors.fill: parent
                anchors.margins: Kirigami.Units.smallSpacing * 2
                text: face.displayTime
                color: face.displayColour || Kirigami.Theme.textColor
                textFormat: Text.PlainText
                horizontalAlignment: Text.AlignHCenter
                verticalAlignment: Text.AlignVCenter
                font.family: Kirigami.Theme.fixedWidthFont.family
                font.pixelSize: Kirigami.Units.gridUnit * 5
                minimumPixelSize: 10
                fontSizeMode: Text.Fit
            }
        }
        RowLayout {
            Layout.fillWidth: true
            spacing: Kirigami.Units.smallSpacing

            // Balance the pin button to keep the mode label centred.
            Item { Layout.preferredWidth: pinButton.implicitWidth }
            PlasmaComponents.Label {
                font: Kirigami.Theme.fixedWidthFont
                Layout.fillWidth: true
                text: face.modeLabel
                horizontalAlignment: Text.AlignHCenter
                textFormat: Text.PlainText
                opacity: 0.8
            }
            PlasmaComponents.ToolButton {
                id: pinButton
                checkable: true
                checked: face.pinned
                icon.name: "window-pin"
                text: face.pinned ? i18n("Unpin clock face") : i18n("Pin clock face")
                display: QQC2.AbstractButton.IconOnly
                Accessible.name: text
                QQC2.ToolTip.text: text
                QQC2.ToolTip.visible: hovered
                onClicked: face.pinToggled()
            }
        }
    }
}
