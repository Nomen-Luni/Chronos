/* SPDX-License-Identifier: GPL-3.0-or-later */
pragma Singleton
import QtQuick
import org.kde.plasma.workspace.dbus as DBus
import org.kde.notification
import org.kde.plasma.plasma5support as Plasma5Support

// All system interactions and active event state live here. No saved timer state.
QtObject {
    id: api
    readonly property string appName: "Chronos"
    readonly property string inhibitorId: inhibitorIdentifier(Qt.resolvedUrl("Chronos.desktop").toString())
    readonly property string inhibitReason: "A timer is active"
    property string mode: "" // alarm-clock, alarm-timer, sleep-clock, sleep-timer, clock, timer
    property double deadline: 0 // milliseconds since epoch
    property string alarmMessage: ""
    property string alarmBehaviour: "both"
    property string alarmSound: ""
    // Null when ineligible, disabled, cleared or already dispatched.
    property var pendingPowerWarning: null
    property var activePowerWarning: null
    property double warningSerial: 0
    property double now: Date.now()
    property bool busy: false
    property bool activating: false
    property bool protectedFromSleep: false // Confirmed at acquisition; not monitored afterwards.
    property var inhibitionTask: null
    readonly property bool inhibitionPending: inhibitionTask !== null
    property double cookie: 0
    property int clients: 0
    property int sessionGeneration: 0
    readonly property bool active: mode !== ""
    readonly property int remainingSeconds: Math.max(0, Math.ceil((deadline - now) / 1000))
    signal error(string message)

    function inhibitorIdentifier(url) {
        // PowerDevil appends .desktop to the inhibitor ID when looking up
        // its display name and icon. KService also accepts an absolute path.
        // Use the bundled entry rather than installing a separate launcher.
        if (!url.startsWith("file:///") || !url.endsWith(".desktop")) return appName
        try {
            return decodeURIComponent(url.slice(7, -8))
        } catch (e) {
            return appName
        }
    }
    function isAlarmMode(value) {
        return value === "alarm-clock" || value === "alarm-timer"
    }
    function isSleepMode(value) {
        return value === "sleep-clock" || value === "sleep-timer"
    }
    function unwrap(value) {
        return value !== null && value !== undefined && value.value !== undefined ? value.value : value
    }
    function call(bus, service, path, iface, member, signature, args) {
        return new Promise((resolve, reject) => {
            bus.asyncCall({service: service, path: path, iface: iface, member: member,
                           signature: signature, arguments: args},
                reply => resolve(reply.value),
                reply => reject(new Error(reply.error.message)))
        })
    }
    function login(member, signature, args) {
        return call(DBus.SystemBus, "org.freedesktop.login1", "/org/freedesktop/login1",
                    "org.freedesktop.login1.Manager", member, signature, args)
    }
    function power(member, signature, args) {
        return call(DBus.SessionBus, "org.freedesktop.PowerManagement.Inhibit",
                    "/org/freedesktop/PowerManagement/Inhibit",
                    "org.freedesktop.PowerManagement.Inhibit", member, signature, args)
    }
    function inhibitSleep() {
        if (cookie > 0 && protectedFromSleep) return Promise.resolve()
        if (cookie > 0) return releaseSleep().then(() => inhibitSleep())
        return power("Inhibit", "(ss)", [inhibitorId, inhibitReason]).then(value => {
            cookie = Number(unwrap(value))
            if (!(cookie > 0)) throw new Error("PowerDevil did not return an inhibitor cookie.")
            if (!active || !clients) return
            // PowerDevil waits five seconds before enforcing a new inhibitor.
            return new Promise(resolve => {
                settle.callback = resolve
                settle.restart()
            })
        }).then(() => {
            if (!active || !clients) return false
            return checkInhibition()
        }).then(ok => {
            if (!active || !clients) return
            if (!ok) throw new Error("PowerDevil did not activate the sleep inhibitor.")
            protectedFromSleep = true
        })
    }
    function checkInhibition() {
        return call(DBus.SessionBus, "org.kde.Solid.PowerManagement.PolicyAgent",
                    "/org/kde/Solid/PowerManagement/PolicyAgent",
                    "org.kde.Solid.PowerManagement.PolicyAgent", "ListInhibitions", "", []).then(rows => {
            return Array.from(rows || []).some(row => String(unwrap(row[0])) === inhibitorId
                                                  && String(unwrap(row[1])) === inhibitReason)
        })
    }
    function releaseSleep() {
        protectedFromSleep = false
        if (!cookie) return Promise.resolve()
        const old = cookie
        return power("UnInhibit", "(u)", [new DBus.uint32(old)]).then(() => {
            if (cookie === old) cookie = 0
        })
    }
    // Sleep protection is independent of event activation. Reuse an in-flight
    // request when replacing an event; never delay the panel or the alarm.
    function ensureSleep() {
        if (!active || !clients || inhibitionPending || protectedFromSleep) return
        inhibitionTask = inhibitSleep().catch(e => {
            if (active && clients)
                error("Sleep inhibition failed, but the timer is still active. " + String(e.message || e))
            return releaseSleep().catch(reportFailure)
        }).then(() => {
            inhibitionTask = null
        })
    }
    function finishSettle() {
        const done = settle.callback
        settle.stop()
        settle.callback = null
        if (done) done()
    }
    function stopSleep() {
        // The event has been cleared. Wake any pending verification early and
        // wait for a late cookie before releasing it, so no lock is leaked.
        finishSettle()
        const pending = inhibitionTask || Promise.resolve()
        return pending.then(() => releaseSleep())
    }
    function clearEvent() {
        displayOffDelay.stop()
        clearPowerWarning()
        mode = ""
        deadline = 0
        alarmMessage = ""
        alarmBehaviour = "both"
        alarmSound = ""
    }
    function reportFailure(e) {
        error(String(e.message || e))
    }
    function finishOperation() {
        activating = false
        busy = false
        if (clients === 0) detachCleanup()
    }
    // All action types share one in-memory deadline. Check power action permission
    // at activation, but do not hand any schedule to logind.
    function activate(newMode, time, message, expectedMode, expectedDeadline, displayOff, behaviour, sound, displaySleepDelay, powerWarningOptions) {
        if (busy || !clients) {
            error("The timer service is busy or unavailable. Please try again.")
            return Promise.resolve(false)
        }
        if (mode !== expectedMode || deadline !== expectedDeadline) {
            error("The active timer changed. Please try again.")
            return Promise.resolve(false)
        }
        const requestTime = Date.now()
        activating = true
        busy = true
        const generation = sessionGeneration
        const sleep = isSleepMode(newMode)
        const actionName = sleep ? "Sleep" : "Shutdown"
        const permission = isAlarmMode(newMode) ? Promise.resolve("yes")
            : login(sleep ? "CanSuspend" : "CanPowerOff", "", [])
        return permission.then(value => {
            if (!clients || generation !== sessionGeneration) return false
            const allowed = String(unwrap(value))
            if (allowed !== "yes") throw new Error(allowed === "challenge"
                ? actionName + " requires interactive authentication. Chronos cannot request it unattended."
                : actionName + " is not currently permitted or available.")
            const activationTime = Date.now()
            if (!Number.isFinite(time) || time <= activationTime) throw new Error("The selected time has already passed.")
            if (active && deadline <= activationTime) throw new Error("The active timer has expired. Please try again.")
            clearPowerWarning()
            mode = newMode
            deadline = time
            alarmMessage = message
            alarmBehaviour = behaviour === "notification" || behaviour === "sound" ? behaviour : "both"
            alarmSound = sound || ""
            now = activationTime
            armPowerWarning(powerWarningOptions, requestTime)
            ensureSleep()
            displayOffDelay.stop()
            if (displayOff) requestDisplaySleep(displaySleepDelay)
            return true
        }).catch(e => {
            if (clients && generation === sessionGeneration) reportFailure(e)
            return false
        }).then(ok => {
            finishOperation()
            return ok
        })
    }
    function removeTimer() {
        if (busy || !active) return
        busy = true
        clearEvent()
        stopSleep().catch(reportFailure).then(finishOperation, finishOperation)
    }
    function tick() {
        now = Date.now()
        if (!clients || !active || busy) return
        if (now < deadline) {
            if (pendingPowerWarning && now >= pendingPowerWarning.at) dispatchPowerWarning()
            return
        }
        busy = true
        const alarm = isAlarmMode(mode)
        const sleep = isSleepMode(mode)
        const message = alarmMessage
        const behaviour = alarmBehaviour
        const sound = alarmSound
        const generation = sessionGeneration
        // Clear before dispatch to ensure an expired timer cannot fire twice.
        clearEvent()
        if (alarm) dispatchAlarm(message, behaviour, sound)
        stopSleep().catch(reportFailure).then(() => {
            if (!alarm && clients && generation === sessionGeneration)
                return login(sleep ? "Suspend" : "PowerOff", "(b)", [false]).catch(e => {
                    error((sleep ? "Scheduled sleep failed. " : "Scheduled shutdown failed. ") + String(e.message || e))
                })
        }).then(finishOperation, finishOperation)
    }
    function attach() {
        clients++
    }
    function detach() {
        clients = Math.max(0, clients - 1)
        if (!clients) {
            sessionGeneration++
            clearEvent()
            alarmPlayer.stop()
            if (!busy) detachCleanup()
        }
    }
    function detachCleanup() {
        if (cookie || inhibitionPending) {
            busy = true
            stopSleep().catch(reportFailure).then(() => { busy = false })
        }
    }
    function notification(member, signature, args) {
        return call(DBus.SessionBus, "org.freedesktop.Notifications", "/org/freedesktop/Notifications",
                    "org.freedesktop.Notifications", member, signature, args)
    }
    function armPowerWarning(options, activationTime) {
        if (isAlarmMode(mode) || !options || !options.enabled) return
        const seconds = Number.isFinite(options.advance) ? Math.max(10, Math.min(600, Math.round(options.advance))) : 30
        const at = deadline - seconds * 1000
        // A lead time longer than the initial duration disables this warning entirely.
        if (at < activationTime) return
        pendingPowerWarning = {at: at, wake: options.wakeDisplay,
            sound: options.sound === "alarm" || options.sound === "none" ? options.sound : "system",
            alarmFile: alarmSound}
    }
    function closePowerNotification(id) {
        if (id > 0) notification("CloseNotification", "(u)", [new DBus.uint32(id)])
            .catch(e => console.warn("Chronos: Could not close power notification. " + String(e.message || e)))
    }
    function clearPowerWarning() {
        pendingPowerWarning = null
        const warning = activePowerWarning
        activePowerWarning = null
        if (warning) {
            if (warning.sound === "alarm") warningPlayer.stop()
            closePowerNotification(warning.id)
        }
    }
    function dispatchPowerWarning() {
        const settings = pendingPowerWarning
        pendingPowerWarning = null
        if (!settings || !active || !clients || busy || Date.now() >= deadline) return
        const sleep = isSleepMode(mode)
        const seconds = Math.max(1, Math.ceil((deadline - Date.now()) / 1000))
        const serial = ++warningSerial
        const warning = {token: "cancel-power-" + serial, dismissToken: "dismiss-power-" + serial,
            id: 0, sound: settings.sound}
        activePowerWarning = warning
        if (settings.wake) {
            // Avoid a pending activation-time display-off undoing this request.
            displayOffDelay.stop()
            displayCommand.connectSource("kscreen-doctor --dpms on")
        }
        const hints = {"urgency": new DBus.byte(2), "suppress-sound": settings.sound !== "system"}
        if (settings.sound === "system") hints["sound-name"] = "message-new-instant"
        const title = sleep ? i18n("Scheduled sleep") : i18n("Scheduled shutdown")
        const body = sleep ? i18np("The system will sleep in %1 second.", "The system will sleep in %1 seconds.", seconds)
            : i18np("The system will shut down in %1 second.", "The system will shut down in %1 seconds.", seconds)
        // The notification stays open until dismissed, cancelled or the event ends.
        notification("Notify", "(susssasa{sv}i)", [appName, new DBus.uint32(0),
            sleep ? "system-suspend" : "system-shutdown", title, body,
            [warning.dismissToken, i18n("OK"), warning.token, sleep ? i18n("Cancel sleep") : i18n("Cancel shutdown")], hints, 0]).then(value => {
            const id = Number(unwrap(value))
            if (!(id > 0)) throw new Error("The notification service did not return an ID.")
            // Cancellation, replacement or expiry may precede this async reply.
            if (activePowerWarning !== warning) closePowerNotification(id)
            else warning.id = id
        }).catch(e => {
            if (activePowerWarning === warning)
                error("Could not display the power notification. The timer is still active. " + String(e.message || e))
        })
        if (settings.sound === "alarm") warningPlayer.playSound(settings.alarmFile)
    }
    function powerNotificationAction(id, action) {
        const warning = activePowerWarning
        if (!warning || !active || !clients || !(warning.id > 0) ||
            warning.id !== Number(unwrap(id))) return
        const key = String(unwrap(action))
        if (key === warning.dismissToken) {
            // Acknowledge the warning without touching the scheduled event or inhibitor.
            clearPowerWarning()
        } else if (key === warning.token && !busy && Date.now() < deadline) {
            removeTimer()
        }
    }
    function dispatchAlarm(message, behaviour, sound) {
        if (behaviour !== "sound") {
            // Notification bodies can contain markup; display user text literally.
            const body = (message || "Alarm").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            call(DBus.SessionBus, "org.freedesktop.Notifications", "/org/freedesktop/Notifications",
                 "org.freedesktop.Notifications", "Notify", "(susssasa{sv}i)",
                 [appName, new DBus.uint32(0), "chronometer", "Alarm", body, ["dismiss", "Dismiss"], {"suppress-sound": true}, -1])
                .catch(e => error("Could not display alarm notification. " + String(e.message || e)))
        }
        if (behaviour !== "notification") alarmPlayer.playSound(sound)
    }
    function requestDisplaySleep(delay = 1000) {
        if (!active || !clients || Date.now() >= deadline) return
        displayOffDelay.interval = Number.isFinite(delay) ? Math.max(0, Math.min(10000, Math.round(delay))) : 1000
        displayOffDelay.restart()
    }
    function turnOffDisplay() {
        if (!active || !clients || Date.now() >= deadline) return
        displayCommand.connectSource("kscreen-doctor --dpms off")
    }
    function displayPowerFinished(command, data) {
        if (data["exit code"] !== 0 || data["exit status"] !== 0) {
            error((command === "kscreen-doctor --dpms on" ? "Could not wake the display. " : "Could not turn off the display. ") + (active ? "The timer is still active. " : "")
                  + String(data.stderr || ""))
        }
    }
    property Timer displayOffDelay: Timer {
        interval: 1000
        onTriggered: api.turnOffDisplay()
    }
    property Plasma5Support.DataSource displayCommand: Plasma5Support.DataSource {
        engine: "executable"
        onNewData: (source, data) => {
            disconnectSource(source)
            api.displayPowerFinished(source, data)
        }
    }
    property Timer settle: Timer {
        interval: 5500
        property var callback
        onTriggered: api.finishSettle()
    }
    property Timer displayTicker: Timer {
        interval: 1000
        repeat: true
        running: api.clients > 0 && api.active
        onTriggered: api.tick()
    }
    property DBus.SignalWatcher powerNotificationWatcher: DBus.SignalWatcher {
        busType: DBus.BusType.Session
        service: "org.freedesktop.Notifications"
        path: "/org/freedesktop/Notifications"
        iface: "org.freedesktop.Notifications"
        function dbusActionInvoked(id, action) { api.powerNotificationAction(id, action) }
    }
    property AlarmPlayer warningPlayer: AlarmPlayer {
        onErrorOccurred: (code, message) => {
            if (api.activePowerWarning)
                api.error("Could not play power notification sound. " + message)
        }
    }
    property AlarmPlayer alarmPlayer: AlarmPlayer {
        onErrorOccurred: (code, message) => api.error("Could not play alarm sound. " + message)
    }
    property Notification errorNotification: Notification {
        componentName: "plasma_workspace"
        eventId: "warning"
        title: api.appName
    }
    onError: message => {
        errorNotification.text = message
        errorNotification.sendEvent()
        console.warn(appName + ": " + message)
    }
}
