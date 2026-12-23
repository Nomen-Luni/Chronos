/* SPDX-License-Identifier: GPL-3.0-or-later */
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as QQC2
import org.kde.kirigami as Kirigami
import org.kde.kcmutils as KCM
import "MenuOrder.js" as MenuOrder

KCM.SimpleKCM {
    id: page
    font: Kirigami.Theme.fixedWidthFont
    property var cfg_menuOrder: []
    readonly property var menuOrder: MenuOrder.validatedOrder(cfg_menuOrder)
    property string cfg_screenSleepPosition: "top"
    property bool cfg_showAlarmTime: true
    property bool cfg_showAlarmCountdown: true
    property bool cfg_showSleepTime: false
    property bool cfg_showSleepCountdown: false
    property bool cfg_showShutdownTime: true
    property bool cfg_showShutdownCountdown: true

    readonly property int enabledCount: Number(cfg_showAlarmTime) + Number(cfg_showAlarmCountdown)
        + Number(cfg_showSleepTime) + Number(cfg_showSleepCountdown)
        + Number(cfg_showShutdownTime) + Number(cfg_showShutdownCountdown)

    // A custom nextCheckState changes checkState without emitting toggled.
    // Commit the accepted value on clicked so Plasma sees cfg_*Changed.
    function nextState(checked) {
        if (checked && enabledCount <= 1) {
            warning.open()
            return Qt.Checked
        }
        return checked ? Qt.Unchecked : Qt.Checked
    }

    function optionLabel(mode) {
        switch (mode) {
        case "alarm-clock": return i18n("Alarm (time)")
        case "alarm-timer": return i18n("Alarm (countdown)")
        case "sleep-clock": return i18n("Sleep (time)")
        case "sleep-timer": return i18n("Sleep (countdown)")
        case "clock": return i18n("Shutdown (time)")
        case "timer": return i18n("Shutdown (countdown)")
        }
        return ""
    }

    function optionKey(mode) {
        switch (mode) {
        case "alarm-clock": return "cfg_showAlarmTime"
        case "alarm-timer": return "cfg_showAlarmCountdown"
        case "sleep-clock": return "cfg_showSleepTime"
        case "sleep-timer": return "cfg_showSleepCountdown"
        case "clock": return "cfg_showShutdownTime"
        case "timer": return "cfg_showShutdownCountdown"
        }
        return ""
    }

    actions: [
        Kirigami.Action {
            id: menuDescriptionAction
            text: i18n("Select menu options visibility and order")
            displayHint: Kirigami.DisplayHint.KeepVisible
            displayComponent: QQC2.Label {
                font: Kirigami.Theme.fixedWidthFont
                text: menuDescriptionAction.text
                opacity: 0.7
            }
        }
    ]

    ColumnLayout {
        spacing: Kirigami.Units.smallSpacing

        RowLayout {
            QQC2.Label { text: i18n("Sleep display on activation") }
            QQC2.ComboBox {
                Accessible.name: i18n("Sleep display on activation")
                textRole: "text"
                valueRole: "value"
                model: [
                    {text: i18n("At top"), value: "top"},
                    {text: i18n("At bottom"), value: "bottom"},
                    {text: i18n("Hidden"), value: "hidden"}
                ]
                currentIndex: page.cfg_screenSleepPosition === "bottom" ? 1
                    : page.cfg_screenSleepPosition === "hidden" ? 2 : 0
                onActivated: page.cfg_screenSleepPosition = currentValue
            }
            Item { Layout.fillWidth: true }
        }
        Item { Layout.preferredHeight: Kirigami.Units.smallSpacing }

        Repeater {
            model: page.menuOrder
            delegate: QQC2.Frame {
                id: card
                required property int index
                required property string modelData
                readonly property string optionKey: page.optionKey(modelData)
                Layout.fillWidth: true

                contentItem: RowLayout {
                    QQC2.Label {
                        text: String(card.index + 1) + "."
                    }
                    QQC2.CheckBox {
                        text: page.optionLabel(card.modelData)
                        checked: page[card.optionKey]
                        nextCheckState: function() { return page.nextState(checked) }
                        onClicked: page[card.optionKey] = checked
                    }
                    Item { Layout.fillWidth: true }
                    QQC2.ToolButton {
                        icon.name: "go-up"
                        enabled: card.index > 0
                        onClicked: page.cfg_menuOrder = MenuOrder.move(page.menuOrder, card.index, -1)
                        QQC2.ToolTip.text: i18n("Move up")
                        QQC2.ToolTip.visible: hovered
                        Accessible.name: i18n("Move menu option up")
                    }
                    QQC2.ToolButton {
                        icon.name: "go-down"
                        enabled: card.index < page.menuOrder.length - 1
                        onClicked: page.cfg_menuOrder = MenuOrder.move(page.menuOrder, card.index, 1)
                        QQC2.ToolTip.text: i18n("Move down")
                        QQC2.ToolTip.visible: hovered
                        Accessible.name: i18n("Move menu option down")
                    }
                }
            }
        }
    }

    QQC2.Dialog {
        id: warning
        font: Kirigami.Theme.fixedWidthFont
        anchors.centerIn: parent
        modal: true
        width: Kirigami.Units.gridUnit * 18
        title: i18n("Menu options")
        standardButtons: QQC2.Dialog.Ok
        contentItem: QQC2.Label {
            text: i18n("At least one scheduling option must remain enabled.")
            wrapMode: Text.WordWrap
        }
    }
}
