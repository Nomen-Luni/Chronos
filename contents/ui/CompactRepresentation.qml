/* SPDX-FileCopyrightText: 2022 Fushan Wen <qydwhotmail@gmail.com>
 * SPDX-License-Identifier: GPL-3.0-or-later */
import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.plasma.components as PlasmaComponents

Item {
    id: compact
    required property string displayTime
    required property string modeIcon
    required property string iconColour
    required property bool vertical
    signal clicked()
    implicitWidth: grid.implicitWidth
    implicitHeight: grid.implicitHeight
    Layout.minimumWidth: grid.implicitWidth
    Layout.minimumHeight: grid.implicitHeight
    Layout.preferredWidth: grid.implicitWidth
    Layout.preferredHeight: grid.implicitHeight
    GridLayout {
        id: grid
        anchors.centerIn: parent
        columns: compact.vertical ? 1 : 2
        columnSpacing: Kirigami.Units.smallSpacing
        rowSpacing: 0
        Kirigami.Icon {
            source: compact.modeIcon
            isMask: compact.iconColour !== ""
            color: compact.iconColour || "transparent"
            Layout.alignment: Qt.AlignCenter
            Layout.preferredWidth: Kirigami.Units.iconSizes.smallMedium
            Layout.preferredHeight: Kirigami.Units.iconSizes.smallMedium
        }
        PlasmaComponents.Label {
            font: Kirigami.Theme.fixedWidthFont
            visible: compact.displayTime !== ""
            text: compact.displayTime
            color: compact.iconColour || Kirigami.Theme.textColor
            Layout.alignment: Qt.AlignCenter
        }
    }
    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.LeftButton
        onClicked: compact.clicked()
    }
}
