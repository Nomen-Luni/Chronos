/* SPDX-FileCopyrightText: 2015 Bernhard Friedreich <friesoft@gmail.com>
 * SPDX-License-Identifier: GPL-2.0-or-later */
import org.kde.plasma.configuration
ConfigModel {
    ConfigCategory {
        name: i18n("General")
        icon: "configure"
        source: "configGeneral.qml"
    }
    ConfigCategory {
        name: i18n("Clock face")
        icon: "clock"
        source: "configClockFace.qml"
    }
    ConfigCategory {
        name: i18n("Alarm")
        icon: "notifications"
        source: "configAlarm.qml"
    }
    ConfigCategory {
        name: i18n("Countdown presets")
        icon: "chronometer"
        source: "configTimes.qml"
    }
    ConfigCategory {
        name: i18n("Time presets")
        icon: "clock"
        source: "configClocks.qml"
    }
    ConfigCategory {
        name: i18n("Menu")
        icon: "view-list-details"
        source: "configMenu.qml"
    }
    ConfigCategory {
        name: i18n("Power notification")
        icon: "notification-active"
        source: "configPowerNotification.qml"
    }
}
