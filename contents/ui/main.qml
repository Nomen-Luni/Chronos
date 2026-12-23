/* SPDX-FileCopyrightText: 2016 Michael Abrahams <miabraha@gmail.com>
 * SPDX-License-Identifier: GPL-3.0-or-later */
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as QQC2
import org.kde.kirigami as Kirigami
import org.kde.plasma.plasmoid
import org.kde.plasma.core as PlasmaCore
import org.kde.plasma.extras as PlasmaExtras
import "." as Local
import "PresetTimes.js" as Times
import "MenuOrder.js" as MenuOrder

PlasmoidItem {
    id: root

    readonly property font menuFont: Kirigami.Theme.fixedWidthFont
    readonly property var api: Local.SystemAPI
    readonly property var presets: Plasmoid.configuration.countdownPresets
    readonly property var popupOrder: MenuOrder.popupOrder(Plasmoid.configuration.menuOrder,
        Plasmoid.configuration.screenSleepPosition)
    readonly property var clockPresets: Plasmoid.configuration.timePresets
    readonly property bool isVertical: Plasmoid.formFactor === PlasmaCore.Types.Vertical
    readonly property string modeIcon: api.isAlarmMode(api.mode) ? "notifications"
        : api.isSleepMode(api.mode) ? "system-suspend"
        : (api.mode === "clock" || api.mode === "timer") ? "system-shutdown" : "chronometer"
    readonly property string eventLabel: api.isAlarmMode(api.mode) ? i18n("Alarm")
        : api.isSleepMode(api.mode) ? i18n("Scheduled sleep") : i18n("Scheduled shutdown")
    readonly property string displayTime: formatDisplayTime(api.mode, api.deadline, api.remainingSeconds,
        Plasmoid.configuration.timeDisplayFormat, Plasmoid.configuration.countdownSecondsDisplay, Plasmoid.configuration.countdownDisplayFormat)
    readonly property bool showDisplayOff: Plasmoid.configuration.screenSleepPosition !== "hidden"
    readonly property bool turnOffDisplay: showDisplayOff && displayOffAction.checked
    readonly property bool canSetTimer: api.clients > 0 && !api.busy

    // Keep the panel compact, even on unusually thick panels.
    preferredRepresentation: compactRepresentation
    activationTogglesExpanded: false
    hideOnWindowDeactivate: true
    fullRepresentation: Local.FullRepresentation {
        displayTime: root.displayTime
        modeLabel: api.active ? root.eventLabel : ""
        displayColour: Plasmoid.configuration.clockFaceColour
        pinned: !root.hideOnWindowDeactivate
        onPinToggled: root.hideOnWindowDeactivate = !root.hideOnWindowDeactivate
    }
    toolTipMainText: api.activating ? "Activating timer…"
        : api.active ? root.eventLabel : "Chronos"
    toolTipSubText: api.activating ? "Scheduling timer"
        : api.active ? displayTime + (api.protectedFromSleep ? " — sleep inhibition confirmed at activation"
            : api.inhibitionPending ? " — checking sleep inhibition" : " — sleep not inhibited")
        : "Click to set a timer"

    Component.onCompleted: {
        Plasmoid.setInternalAction("chronosPresetNotice", presetNoticeAction)
        initializeDisplayOff()
        api.attach()
    }
    Connections {
        target: Plasmoid.configuration
        function onDefaultScreenSleepChanged() { root.initializeDisplayOff() }
    }

    function initializeDisplayOff() {
        const preference = Plasmoid.configuration.defaultScreenSleep
        displayOffAction.checked = preference === "yes" ||
            (preference !== "no" && Plasmoid.configuration.lastScreenSleep)
        // Remember the effective choice, including one set by a fixed default.
        if (Plasmoid.configuration.lastScreenSleep !== displayOffAction.checked)
            Plasmoid.configuration.lastScreenSleep = displayOffAction.checked
    }
    Component.onDestruction: api.detach()

    function formatAbsoluteTime(deadline, format) {
        const time = new Date(deadline)
        return Times.formatClock(Times.clockText(time.getHours() * 60 + time.getMinutes()), format)
    }

    function formatDisplayTime(mode, deadline, remainingSeconds, format, secondsDisplay, timerFormat) {
        if (!mode) return ""
        if (mode !== "timer" && mode !== "alarm-timer" && mode !== "sleep-timer")
            return formatAbsoluteTime(deadline, format)
        return Times.formatTimer(remainingSeconds, secondsDisplay, timerFormat)
    }

    function showClock() {
        // Reset the popup state, including after dismissal by Plasma.
        root.expanded = false
        clockOpenDelay.restart()
    }

    Timer {
        id: clockOpenDelay
        // Plasma synchronises the expanded state 100 ms after hiding its popup.
        // Wait 150 ms to avoid a race condition that can prevent the clock face
        // from reopening after dismissal by clicking outside it.
        interval: 150
        repeat: false
        onTriggered: {
            if (api.active && Date.now() < api.deadline) root.expanded = true
        }
    }

    function activate(mode, deadline, message, expectedMode, expectedDeadline, behaviour, sound) {
        const displayOff = root.turnOffDisplay
        api.activate(mode, deadline, message, expectedMode, expectedDeadline, displayOff, behaviour, sound,
                     Plasmoid.configuration.displaySleepDelay, {
                         enabled: Plasmoid.configuration.notifyBeforePowerAction,
                         advance: Plasmoid.configuration.powerNotificationAdvance,
                         wakeDisplay: Plasmoid.configuration.wakeDisplayForNotification,
                         sound: Plasmoid.configuration.powerNotificationSound
                     }).then(ok => {
            if (!ok || !api.active) return
            root.hideOnWindowDeactivate = !Plasmoid.configuration.pinClockFaceOnActivation
            if (displayOff) root.expanded = false
            else if (Plasmoid.configuration.showLargeClockFace) root.showClock()
        })
    }

    Connections {
        target: api
        function onActiveChanged() {
            if (!api.active) {
                clockOpenDelay.stop()
                root.expanded = false
                root.hideOnWindowDeactivate = true
            }
        }
    }

    function propose(mode, deadline, message, behaviour = Plasmoid.configuration.alarmBehaviour) {
        if (!canSetTimer) return
        const sound = Plasmoid.configuration.alarmSound
        if (api.active) {
            replaceDialog.openFor(mode, deadline, message, api.mode, api.deadline, behaviour, sound)
        } else {
            root.activate(mode, deadline, message, "", 0, behaviour, sound)
        }
    }

    function startPreset(mode, minutes) {
        propose(mode, Date.now() + minutes * 60000, "")
    }

    function startClockPreset(mode, value) {
        const deadline = Times.clockDeadline(value, Date.now())
        if (Number.isFinite(deadline)) propose(mode, deadline, "")
    }

    // Actions used exclusively by the left-click menu.
    PlasmaCore.Action {
        id: displayOffAction
        font: root.menuFont
        visible: !api.active && root.showDisplayOff
        text: i18n("Sleep display on activation")
        checkable: true
        onTriggered: Plasmoid.configuration.lastScreenSleep = checked
    }
    PlasmaCore.Action {
        id: showClockAction
        font: root.menuFont
        text: i18n("Show clock face")
        icon.name: "clock"
        visible: api.active
        enabled: !api.activating
        onTriggered: root.showClock()
    }
    PlasmaCore.Action {
        id: sleepDisplayAction
        font: root.menuFont
        text: i18n("Sleep display now")
        icon.name: "video-display"
        visible: api.active && root.showDisplayOff
        enabled: !api.busy
        onTriggered: api.requestDisplaySleep(Plasmoid.configuration.displaySleepDelay)
    }
    PlasmaCore.Action {
        id: removeAction
        font: root.menuFont
        text: api.isAlarmMode(api.mode) ? i18n("Cancel alarm")
            : api.isSleepMode(api.mode) ? i18n("Cancel sleep") : i18n("Cancel shutdown")
        icon.name: "edit-clear"
        visible: api.active
        enabled: !api.busy
        onTriggered: api.removeTimer()
    }

    compactRepresentation: Local.CompactRepresentation {
        id: compactItem
        displayTime: root.displayTime
        modeIcon: root.modeIcon
        iconColour: Plasmoid.configuration.taskbarIconColour
        vertical: root.isVertical
        // Apply the configured order once at creation and on order changes.
        function updateMenuOrder() {
            const items = { "display-off": displayOffMenuItem, "display-separator": clickDisplaySeparator,
                "alarm-clock": alarmClockMenuItem, "alarm-timer": alarmTimerMenuItem,
                "sleep-clock": sleepClockMenuItem, "sleep-timer": sleepTimerMenuItem,
                "clock": clockMenuItem, "timer": timerMenuItem }
            // Inserting an existing item moves it without recreating its submenu.
            for (const mode of root.popupOrder) clickMenu.addMenuItem(items[mode], showClockMenuItem)
        }
        Component.onCompleted: Qt.callLater(compactItem.updateMenuOrder)
        Connections {
            target: root
            function onPopupOrderChanged() { Qt.callLater(compactItem.updateMenuOrder) }
        }
        onClicked: {
            clockOpenDelay.stop()
            root.expanded = false
            clickMenu.openRelative()
        }

        PlasmaExtras.Menu {
            id: clickMenu
            visualParent: compactItem
            placement: Plasmoid.location === PlasmaCore.Types.TopEdge ? PlasmaExtras.Menu.BottomPosedLeftAlignedPopup
                : Plasmoid.location === PlasmaCore.Types.LeftEdge ? PlasmaExtras.Menu.RightPosedTopAlignedPopup
                : Plasmoid.location === PlasmaCore.Types.RightEdge ? PlasmaExtras.Menu.LeftPosedTopAlignedPopup
                : PlasmaExtras.Menu.TopPosedLeftAlignedPopup

            PlasmaExtras.MenuItem {
                id: alarmClockMenuItem
                property Binding fixedFontBinding: Binding {
                    target: alarmClockMenuItem.action
                    property: "font"
                    value: root.menuFont
                }
                text: "Alarm (time)"
                icon: "notifications"
                enabled: root.canSetTimer
                visible: !api.active && Plasmoid.configuration.showAlarmTime
            }
            PlasmaExtras.MenuItem {
                id: alarmTimerMenuItem
                property Binding fixedFontBinding: Binding {
                    target: alarmTimerMenuItem.action
                    property: "font"
                    value: root.menuFont
                }
                text: "Alarm (countdown)"
                icon: "notifications"
                enabled: root.canSetTimer
                visible: !api.active && Plasmoid.configuration.showAlarmCountdown
            }
            PlasmaExtras.MenuItem {
                id: sleepClockMenuItem
                property Binding fixedFontBinding: Binding {
                    target: sleepClockMenuItem.action
                    property: "font"
                    value: root.menuFont
                }
                text: "Sleep (time)"
                icon: "system-suspend"
                enabled: root.canSetTimer
                visible: !api.active && Plasmoid.configuration.showSleepTime
            }
            PlasmaExtras.MenuItem {
                id: sleepTimerMenuItem
                property Binding fixedFontBinding: Binding {
                    target: sleepTimerMenuItem.action
                    property: "font"
                    value: root.menuFont
                }
                text: "Sleep (countdown)"
                icon: "system-suspend"
                enabled: root.canSetTimer
                visible: !api.active && Plasmoid.configuration.showSleepCountdown
            }
            PlasmaExtras.MenuItem {
                id: clockMenuItem
                property Binding fixedFontBinding: Binding {
                    target: clockMenuItem.action
                    property: "font"
                    value: root.menuFont
                }
                text: "Shutdown (time)"
                icon: "system-shutdown"
                enabled: root.canSetTimer
                visible: !api.active && Plasmoid.configuration.showShutdownTime
            }
            PlasmaExtras.MenuItem {
                id: timerMenuItem
                property Binding fixedFontBinding: Binding {
                    target: timerMenuItem.action
                    property: "font"
                    value: root.menuFont
                }
                text: "Shutdown (countdown)"
                icon: "system-shutdown"
                enabled: root.canSetTimer
                visible: !api.active && Plasmoid.configuration.showShutdownCountdown
            }
            PlasmaExtras.MenuItem { id: displayOffMenuItem; action: displayOffAction }
            PlasmaExtras.MenuItem { id: clickDisplaySeparator; separator: true; visible: !api.active && root.showDisplayOff }
            PlasmaExtras.MenuItem { id: showClockMenuItem; action: showClockAction }
            PlasmaExtras.MenuItem { action: sleepDisplayAction }
            PlasmaExtras.MenuItem { action: removeAction }
        }
        Local.PresetMenu {
            menuFont: root.menuFont
            presets: root.clockPresets
            clock: true
            timeDisplayFormat: Plasmoid.configuration.timeDisplayFormat
            Component.onCompleted: visualParent = alarmClockMenuItem.action
            onPresetSelected: value => root.startClockPreset("alarm-clock", value)
            onCustomSelected: inputDialog.openFor("alarm-clock")
        }
        Local.PresetMenu {
            menuFont: root.menuFont
            presets: root.presets
            countdownDisplayFormat: Plasmoid.configuration.countdownDisplayFormat
            Component.onCompleted: visualParent = alarmTimerMenuItem.action
            onPresetSelected: minutes => root.startPreset("alarm-timer", minutes)
            onCustomSelected: inputDialog.openFor("alarm-timer")
        }
        Local.PresetMenu {
            menuFont: root.menuFont
            presets: root.clockPresets
            clock: true
            timeDisplayFormat: Plasmoid.configuration.timeDisplayFormat
            Component.onCompleted: visualParent = sleepClockMenuItem.action
            onPresetSelected: value => root.startClockPreset("sleep-clock", value)
            onCustomSelected: inputDialog.openFor("sleep-clock")
        }
        Local.PresetMenu {
            menuFont: root.menuFont
            presets: root.presets
            countdownDisplayFormat: Plasmoid.configuration.countdownDisplayFormat
            Component.onCompleted: visualParent = sleepTimerMenuItem.action
            onPresetSelected: minutes => root.startPreset("sleep-timer", minutes)
            onCustomSelected: inputDialog.openFor("sleep-timer")
        }
        Local.PresetMenu {
            menuFont: root.menuFont
            presets: root.clockPresets
            clock: true
            timeDisplayFormat: Plasmoid.configuration.timeDisplayFormat
            Component.onCompleted: visualParent = clockMenuItem.action
            onPresetSelected: value => root.startClockPreset("clock", value)
            onCustomSelected: inputDialog.openFor("clock")
        }
        Local.PresetMenu {
            menuFont: root.menuFont
            presets: root.presets
            countdownDisplayFormat: Plasmoid.configuration.countdownDisplayFormat
            Component.onCompleted: visualParent = timerMenuItem.action
            onPresetSelected: minutes => root.startPreset("timer", minutes)
            onCustomSelected: inputDialog.openFor("timer")
        }
    }

    // Settings have their own QML engine and are destroyed on OK. Register an
    // internal action to let either settings page open an applet-owned dialog.
    PlasmaCore.Action {
        id: presetNoticeAction
        visible: false
        signal noticeRequested()
        onNoticeRequested: {
            duplicateNotice.show()
            duplicateNotice.requestActivate()
        }
    }
    QQC2.ApplicationWindow {
        id: duplicateNotice
        font: Kirigami.Theme.fixedWidthFont
        visible: false
        flags: Qt.Dialog
        title: i18n("Duplicate presets")
        width: Kirigami.Units.gridUnit * 22
        height: noticeLayout.implicitHeight + Kirigami.Units.largeSpacing * 2
        ColumnLayout {
            id: noticeLayout
            anchors.fill: parent
            anchors.margins: Kirigami.Units.largeSpacing
            QQC2.Label {
                text: i18n("Duplicate entries were removed.")
                wrapMode: Text.WordWrap
                Layout.fillWidth: true
            }
            QQC2.Button {
                text: i18n("OK")
                Layout.alignment: Qt.AlignRight
                onClicked: duplicateNotice.close()
            }
        }
    }

    Local.TimerDialog {
        id: inputDialog
        timeDisplayFormat: Plasmoid.configuration.timeDisplayFormat
        defaultAlarmBehaviour: Plasmoid.configuration.alarmBehaviour
        onSubmitted: (mode, deadline, message, behaviour) => root.propose(mode, deadline, message, behaviour)
    }
    Local.ReplaceDialog {
        id: replaceDialog
        onConfirmed: (mode, deadline, message, expectedMode, expectedDeadline, behaviour, sound) =>
            root.activate(mode, deadline, message, expectedMode, expectedDeadline, behaviour, sound)
    }
}
