/* SPDX-License-Identifier: GPL-3.0-or-later */
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as QQC2
import org.kde.kirigami as Kirigami
import org.kde.kcmutils as KCM

KCM.SimpleKCM {
    id: page
    font: Kirigami.Theme.fixedWidthFont
    property bool cfg_notifyBeforePowerAction: true
    property int cfg_powerNotificationAdvance: 30
    property bool cfg_wakeDisplayForNotification: true
    property string cfg_powerNotificationSound: "system"

    ColumnLayout {
        spacing: Kirigami.Units.smallSpacing

        QQC2.CheckBox {
            text: i18n("Notify prior to sleep or shutdown")
            checked: page.cfg_notifyBeforePowerAction
            onToggled: page.cfg_notifyBeforePowerAction = checked
        }
        QQC2.Label {
            text: i18n("Notification advance warning period:")
            enabled: page.cfg_notifyBeforePowerAction
            Layout.topMargin: Kirigami.Units.gridUnit
        }
        RowLayout {
            enabled: page.cfg_notifyBeforePowerAction
            QQC2.SpinBox {
                Accessible.name: i18n("Notification advance warning period")
                from: 10
                to: 600
                editable: true
                value: page.cfg_powerNotificationAdvance
                onValueModified: page.cfg_powerNotificationAdvance = value
            }
            QQC2.Label { text: i18n("s") }
        }
        QQC2.CheckBox {
            text: i18n("Wake display for notification")
            enabled: page.cfg_notifyBeforePowerAction
            Layout.topMargin: Kirigami.Units.gridUnit
            checked: page.cfg_wakeDisplayForNotification
            onToggled: page.cfg_wakeDisplayForNotification = checked
        }
        QQC2.Label {
            text: i18n("Notification audible alarm:")
            enabled: page.cfg_notifyBeforePowerAction
            Layout.topMargin: Kirigami.Units.gridUnit
        }
        QQC2.ComboBox {
            Accessible.name: i18n("Notification audible alarm")
            enabled: page.cfg_notifyBeforePowerAction
            textRole: "text"
            valueRole: "value"
            model: [
                {text: i18n("Default system notification sound"), value: "system"},
                {text: i18n("Configured alarm sound"), value: "alarm"},
                {text: i18n("None"), value: "none"}
            ]
            currentIndex: page.cfg_powerNotificationSound === "alarm" ? 1
                : page.cfg_powerNotificationSound === "none" ? 2 : 0
            onActivated: page.cfg_powerNotificationSound = currentValue
        }
    }
}
