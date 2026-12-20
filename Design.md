# Chronos — Design

Chronos is a standalone, QML-only adaptation of the KDE Plasma Timer applet from `kdeplasma-addons` 6.7.5. This document describes the implementation as of Chronos 0.1.72.

## Design principles

- Keep the widget lightweight, with a small, maintainable implementation using existing Plasma and Qt facilities.
- Keep system interaction and active event state separate from presentation and settings.
- Share scheduling logic and UI components between the four scheduling modes rather than maintaining separate implementations.
- Keep active timers local to the widget; do not create persistent system shutdown schedules.
- Avoid recurring polling where it is not required. Do not install notification definitions, custom daemons or persistent services outside the widget package.

## Architecture

`SystemAPI.qml` owns active event state, action dispatch, logind calls, PowerDevil inhibitor management and notifications. It is a QML singleton, shared by widget instances within the same QML engine.

`main.qml` coordinates actions, dialogs, widget lifecycle and display bindings. The presentation layer formats the raw deadline and remaining seconds; `SystemAPI.qml` remains responsible for system interaction and event state.

| Component                                             | Responsibility                                                                                                        |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `SystemAPI.qml`                                       | Shared event state, scheduling, cancellation, expiry, sleep inhibition and system actions.                            |
| `main.qml`                                            | UI coordination, menu actions, configuration bindings and clock face management.                                      |
| `CompactRepresentation.qml`, `FullRepresentation.qml` | Passive panel display and large clock face.                                                                           |
| `TimerDialog.qml`, `ReplaceDialog.qml`                | Custom scheduling input and replacement confirmation; neither calls system services.                                  |
| `PresetMenu.qml`                                      | Shared implementation of the four scheduling submenus.                                                                |
| `PresetSettings.qml`, `PaddedSpinBox.qml`             | Shared preset editor and numeric input with deferred zero-padding. The numeric editor is also used in custom dialogs. |
| `PresetTimes.js`                                      | Time parsing, validation, deadline calculation, formatting, sorting and duplicate detection.                          |
| `MenuOrder.js`                                        | Validation and construction of the configured popup menu order.                                                       |
| `AlarmBehaviourCombo.qml`                             | Shared alarm behaviour selector for settings and custom alarm dialogs.                                                |
| `AlarmPlayer.qml`                                     | Audio playback through Qt Multimedia, used for both alarm dispatch and sound preview.                                 |
| `contents/config/main.xml`                            | Persistent widget preferences and initial preset lists.                                                               |

## Scheduling and event lifecycle

All four scheduling modes use the same in-memory absolute deadline, rather than counting timer ticks:

- Alarm (time)
- Alarm (countdown)
- Shutdown (time)
- Shutdown (countdown)

Countdown deadlines are calculated from the current time and the selected duration. Absolute-time deadlines represent the next occurrence of the selected local clock time; if that time has already passed, the following calendar day is used.

Chronos has one active event per shared QML engine. Normally, the active event must be removed before scheduling another. If an event becomes active while a custom scheduling dialog is already open, replacement requires confirmation. Activation checks the expected existing mode and deadline to guard against stale replacement requests.

At activation, shutdowns require a positive non-interactive capability check (`CanPowerOff`). Alarm activation does not require this check. The event is displayed as soon as scheduling succeeds, independently of the asynchronous sleep inhibition request.

At expiry, Chronos clears the active event before dispatch so that it cannot fire twice:

- An alarm dispatches its configured notification and/or sound, and the sleep inhibitor is released.
- A shutdown releases the sleep inhibitor before requesting a normal shutdown through logind (`PowerOff(false)`).

A failed shutdown is reported via a KDE warning notification. There are no automatic retries, interactive authentication prompts or inhibitor overrides. Permissions and blocking inhibitors can change between activation and expiry.

Removing the last widget discards the active event and releases its inhibitor. Restarting Plasma discards all Chronos events. No event state is written to disk or scheduled in logind. Chronos does not discover, change or cancel external systemd shutdown schedules. A shutdown request already sent to logind cannot be recalled by Chronos.

## Sleep inhibition and display power

Chronos requests a PowerDevil sleep inhibitor asynchronously on activation and retains the returned cookie for release. After a 5.5-second settling delay, it performs a one-shot verification using `ListInhibitions`, matching the inhibitor identifier and reason. The identifier is the absolute path to the bundled `contents/ui/Chronos.desktop` entry without its extension; PowerDevil uses this entry to resolve Chronos’s name and icon. No file is installed outside the plasmoid package, and the ordinary application name remains unchanged for notifications. The check is not a continuous guarantee of protection or a cookie-specific query.

If acquisition or verification fails, a KDE warning notification explains that the timer remains active. The tooltip reports the initial verification result, not live protection status. Subsequent loss of inhibition is deliberately not monitored or reported. Replacing an active event reuses its existing verified inhibitor. Removing or completing an event releases any inhibitor, including one whose acquisition is pending. PowerDevil also releases its locks if the Plasma D-Bus client exits.

Display power-off is independent of system sleep inhibition. If selected on successful activation, or requested through **Sleep display now** during an active timer, the same one-shot delay requests display power-off after the initiating widget’s configured delay (1000 ms by default) using `kscreen-doctor --dpms off`. Cancellation or replacement clears a pending request. The action does not explicitly lock the screen or change automatic locking settings; failure does not cancel the event.

Chronos cannot execute while the system is suspended or hibernated. It does not schedule hardware wake-up events. If Plasma survives suspension and the deadline passes while asleep, the event is handled on a subsequent tick after resume.

## Timing and polling

| Timer            | Interval              | Purpose                                                                                                       |
| ---------------- | --------------------- | ------------------------------------------------------------------------------------------------------------- |
| `displayTicker`  | 1 second, recurring   | Updates the current time and checks the deadline, only while an event is active and a widget instance exists. |
| `settle`         | 5.5 seconds, one-shot | Allows PowerDevil to settle before the initial inhibitor verification.                                        |
| `displayOffDelay` | Configurable, one-shot (1000 ms default) | Delays the optional display power-off request. |
| `clockOpenDelay` | 150 ms, one-shot      | Avoids a Plasma expanded-state race when reopening the large clock face.                                      |

There is no recurring Chronos polling while idle and no recurring D-Bus polling in either state. The active ticker reads the system clock locally. Absolute deadlines avoid accumulated tick-count drift; execution is nevertheless subject to the QML event loop and system availability.

## Alarm output

Alarm behaviour is one of Notification and sound, Notification only, or Sound only. Preset alarms use the configured defaults. Custom alarms can override behaviour and supply an optional message; Sound only hides the message field without discarding its draft. Behaviour and sound are captured at scheduling and are not changed by subsequent settings edits.

Alarm notifications are sent directly through `org.freedesktop.Notifications` with a Dismiss action and notification sound suppressed. Audio is played independently through Qt Multimedia. The empty sound setting selects the bundled `contents/sounds/alarm.wav`; custom audio files are referenced in place, not copied. Preview uses the same player component as alarm dispatch. No `.notifyrc` file is installed or registered by Chronos. Warning notifications use KDE's existing `plasma_workspace` notification component.

## Presentation and configuration

The left-click menu uses four instances of `PresetMenu.qml`. Its action order is updated at creation and when the configured order or display-off placement changes, rather than on each opening. The active-timer menu offers **Sleep display now** below **Show clock face**, unless the display sleep checkbox position is set to Hidden. The right-click context menu is managed by Plasma. The large clock face is independent of the timer lifecycle: dismissing it does not cancel the event. Completion or removal closes the face and resets the pin.

Both relative-time submenus share the countdown preset list; both absolute-time submenus share the time preset list. Countdown presets are stored in whole minutes and time presets as 24-hour `HH:mm` strings, independently of display formatting. The settings editor sorts and removes duplicates on saving; popup menus display the saved order directly, without sorting. Invalid configured presets are disabled until corrected in settings. Custom scheduling remains available when a preset list is empty.

Preferences are persisted through Plasma's widget configuration. Active event state and inhibition cookies are held in memory only.

## Dependencies and integration

Chronos declares Plasma API 6.6 as its minimum; this declaration alone does not establish runtime compatibility with Plasma 6.6.

The implementation uses Plasma's workspace D-Bus QML module, systemd-logind, PowerDevil, KDE's notification module, Qt Multimedia and the standard Plasma/Kirigami UI and configuration facilities. The optional display power-off action uses the Plasma5Support executable data engine to invoke `kscreen-doctor` (Wayland DPMS support). No compiled Chronos C++ component, custom helper daemon, sudoers changes or persistent service is required.

## Validation

The mock-only Node tests exercise backend state transitions and custom alarm dialog behaviour:

```sh
node tests/systemapi-test.cjs
node tests/alarm-dialog-test.cjs
```

These tests do not contact real system services. QML loading, D-Bus marshalling, popup focus and stacking, settings persistence, menu rendering, actual sound and notification delivery, sleep inhibition and shutdown require live verification in Plasma. See the README for installation, usage and manual testing instructions.
