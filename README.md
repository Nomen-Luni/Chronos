# Chronos (0.1.67)

A standalone, QML-only adaptation of the KDE Plasma Timer applet from
`kdeplasma-addons` 6.7.5.

## Install

The package declares Plasma API 6.6 as its minimum. This declaration alone
does not establish runtime compatibility with Plasma 6.6.

```sh
kpackagetool6 -t Plasma/Applet -i Chronos-0.1.67-install.zip
```

For an upgrade, use `-u` instead of `-i`. Add **Chronos** from the Plasma
widget picker. The original KDE Timer remains untouched.

Version 0.1.60 changes the package ID from `nomenluni.shutdowntimer` to
`nomenluni.chronos`. When upgrading from an earlier version, cancel any active
event, remove the old widget instances, and uninstall the old package:

```sh
kpackagetool6 -t Plasma/Applet -r nomenluni.shutdowntimer
```

Install the current version using `-i` as above and restart Plasma with
`systemctl --user restart plasma-plasmashell.service`. Add Chronos again and
reconfigure it as needed; settings are not migrated automatically. Subsequent
upgrades of the new package use `-u`.

No compilation, sudoers edits, custom daemons or persistent services are
needed. Requires systemd-logind, PowerDevil, Plasma's workspace D-Bus QML
module, KDE's notification module (for warnings), Qt Multimedia QML, and the Plasma5Support executable data
engine. The optional screen-off action uses `kscreen-doctor` (Wayland DPMS
support).

Chronos sends ordinary desktop alarm notifications via the freedesktop D-Bus
interface and plays alarm audio through Qt Multimedia. It does not install or
register any notification definition outside its package. A short default
alarm chime (generated for Chronos, GPL-3.0-or-later) is bundled; custom audio
files are referenced in place, not copied.
Qt Multimedia and a working audio backend are required for sound playback.
Desktop notifications remain subject to Plasma notification settings; direct
sound playback is independent of notification sound settings.

## Usage

Left-click to open the Chronos menu. Right-click to configure the widget
using the native Plasma context menu; standard Plasma actions may also appear.
When no timer or alarm is active, the scheduling actions are shown:

- Alarm (time): absolute-time presets and Custom; presets use the default alarm message, and Custom allows an optional message.
- Alarm (countdown): configurable presets and Custom (whole minutes). Presets start
  an alarm with the default message; Custom allows an optional message.
- Shutdown (time): absolute-time presets and Custom. A time already passed means tomorrow (also for clock alarms).
- Shutdown (countdown): configurable presets and Custom (whole minutes).

While a timer or alarm is active, only these two Chronos actions are shown:

- Show clock face: open the large panel popup while an event is active.
- Remove timer: cancel the event and release the sleep inhibitor.

The scheduling actions and screen-off option return after removal or completion.
Completed alarm notifications include a Dismiss button in addition to KDE's standard close control.

The Menu settings page lets you show, hide and reorder the four scheduling
options in the left-click menu. Their default order is Alarm (time), Alarm (countdown),
Shutdown (time), Shutdown (countdown). A single **Sleep screen on activation**
dropdown selects At top (default), At bottom or Hidden, with a separator between
it and the scheduling options when visible. At bottom places it after the scheduling options. Hiding screen-off removes its separator and prevents display
power-off on subsequent activations without forgetting the checkbox selection.
Hidden scheduling items retain their positions. Invalid menu orders fall back
to the default order.
At least one scheduling option must remain enabled. A warning dialog rejects
attempts to disable the last scheduling option. Configure is available from the native right-click
menu only. Hiding a scheduling option does not cancel an existing event.
Changes take effect when applied.

The General settings page offers **Sleep screen on activation - default value**:
Remember last (default, initially unchecked), Sleep (checked) or Do not sleep
(unchecked). The checkable **Sleep screen on activation** action appears in the left-click menu. A manual selection remains in
force for subsequent timers in this widget session and is saved for Remember
last. Applying a changed default resets the current selection. For all four
modes, a successful activation with the option checked requests display power-off
one second later using `kscreen-doctor --dpms off`. Cancellation or replacement
clears a pending request. The action does not explicitly lock the screen or
change automatic locking settings. Failure to turn off the screen does not
cancel the event.

The General page also offers display formatting settings. The **Time display format** setting
selects 24-hour time or 12-hour time with am/pm (default) for both the panel
and large clock face, time preset menus and custom time inputs. **Countdown display format** selects total minutes (default) or zero-padded hours and minutes (for example 01h05m). Empty hour and minute fields are omitted in hours/minutes mode. **Display seconds for countdowns** controls countdown precision on both displays: Always appends seconds, Never rounds up to minutes, and When <1 minute remains (default) shows seconds alone in the final minute. Countdown presets use the selected countdown format without seconds; time and countdown preset labels are space-padded within each submenu. Hours/minutes preset editors use 00–99 hours and 00–59 minutes; longer existing presets are preserved and can be edited in Minutes mode. Chronos-owned text uses KDE's fixed-width font; Plasma-owned settings chrome, context actions and notifications retain their host fonts. Absolute clock modes are unaffected.

The **Clock face** settings page offers **Show large clock face on activation** (off by default), **Clock face pinned on creation of new timer** (off by default), and **Clock display colour**. The pin preference is applied on successful creation of a new Chronos event, even if the face is opened manually later. The colour picker changes the large clock digits only; **Use theme default.** restores the default theme-dependent colour. The popup uses the system fixed-width font and selected time format. The clock popup is not opened automatically when
screen-off is selected. Dismissing it
does not cancel the timer; Show clock face reopens it. The pin button keeps
the popup open when it loses focus; unpinning restores normal dismissal.
Clicking the panel widget still closes the clock face and opens the menu.
The pin is retained while the timer is active, but completion or removal
closes the face and resets the pin. The compact panel display and left-click scheduling menu are retained.

The **Alarm** settings page selects the default alarm behaviour (Notification
and sound, Notification only, or Sound only) and the sound file, with a preview
button and a reset to the bundled default. Choose opens the file picker in
`/usr/share/sounds/` each time, or another standard sound directory if that is
unavailable, falling back to the home directory if none is found. Sound controls are disabled for
Notification only. Preset alarms use these defaults. Both custom alarm dialogs
use the same behaviour dropdown, initialised from the default for each opening;
changes apply only to the individual alarm. Sound only hides the Message field;
switching back restores the draft. Behaviour and sound are captured for each
event when scheduled and are not changed by subsequent settings edits.

In the Countdown presets settings page, the title bar contains the live preset
count and Add preset action, using native Kirigami title-bar actions. New presets start at 15 minutes. Edit or remove any number of presets (including zero). The fixed Popup menu order
control below the title sorts the popup presets by delay, low to high
(default) or high to low. The settings list is sorted on opening the page,
when changing the sort direction, or when clicking Sort. Rows stay stationary
while editing, including when leaving a field or pressing Enter.
Newly added presets appear at the bottom until sorted. Leading zeros are restored
when a numeric field is committed, not while typing. Non-empty numeric values outside a field’s
range are clamped immediately while typing. Empty fields are allowed during
editing. The same deferred spinbox editor is used in the custom time dialogs. Duplicate entries are allowed during editing. Apply, OK and Sort remove
duplicate entries and display an informational dialog. Apply and OK save the
presets in the selected sort order, including when only the direction changes.
The popup menus display the saved order directly, without sorting. The left-click
menu's action order is updated on creation and when the configured order or
screen-off placement changes, not on each opening.
The Time presets page uses the same layout and editing controls, with times in the selected display format (including an am/pm selector in 12-hour mode). Presets are always stored as 24-hour HH:mm strings. It starts empty; Add preset creates an editable 08:00 entry. Popup menu order sorts
by time of day, early to late (default) or late to early, independent of the
12/24-hour display format. Both absolute-time submenus share this list.
Both relative-time submenus share the same countdown presets. Custom remains available
even if no presets are configured. Both time modes use the selected time display format. Both countdown
modes use the countdown precision selected in General.

Chronos has one active timer per shared QML engine. Normally, remove an
active event before scheduling another. If an event becomes active while a
custom scheduling dialog is already open, replacement still requires
confirmation. Chronos does not discover, change or cancel external systemd
shutdown schedules.

`SystemAPI.qml` owns event state, action dispatch, logind calls, PowerDevil
inhibitor management and notifications. It is a QML singleton (shared within
a QML engine). All four modes use the same in-memory absolute deadline, rather
than counting timer ticks. At activation, shutdowns require a positive
non-interactive capability check (`CanPowerOff`). At expiry, Chronos clears the
timer and either dispatches the selected alarm notification/sound or requests a normal shutdown
through logind (`PowerOff(false)`), after releasing its sleep inhibitor.
A failed shutdown is reported once via a KDE warning notification; there are
no automatic retries, interactive authentication prompts or inhibitor overrides.
Permissions and blocking inhibitors can change between activation and expiry.

The PowerDevil inhibitor is checked once, after a 5.5-second settling delay,
asynchronously after the event has started. If acquisition or verification
fails, a KDE warning notification explains that the timer remains active.
The tooltip reports the initial verification result, not live protection
status. Subsequent loss of inhibition is not monitored or reported, so the
computer may sleep before the deadline if protection is overridden or lost.
Replacing an active event reuses its existing verified inhibitor. Removing
or completing a timer releases any inhibitor, including one whose acquisition
is pending.

Removing the last widget discards either type of timer and releases its
inhibitor. Plasma restart discards all Chronos timers; no event state is
written to disk or scheduled in logind. PowerDevil releases its locks if the
Plasma D-Bus client exits. A shutdown request already sent to logind cannot
be recalled by Chronos.

## UI structure

`main.qml` coordinates actions, dialogs and display bindings. The left-click
menu uses four instances of `PresetMenu.qml` for the scheduling submenus.
The right-click menu is managed by Plasma. `TimerDialog.qml` and `ReplaceDialog.qml` emit selections
without calling system services. `CompactRepresentation.qml` and `FullRepresentation.qml` are passive.
The presentation layer formats the raw deadline and remaining seconds;
`SystemAPI.qml` remains responsible for system interaction and event state.
The timer is displayed as soon as scheduling succeeds; the tooltip reports
sleep inhibition as pending during verification.
Initial preset lists are defined in `contents/config/main.xml`. `PresetSettings.qml` is shared by the two settings pages, and `PresetTimes.js` shares clock parsing and deadline calculation between menus and the custom dialog. Invalid
configured presets are disabled in the menu until corrected in settings.

## Testing status

The mock-only Node tests exercise backend state transitions;
they do not contact actual system services:

```sh
node tests/systemapi-test.cjs
node tests/alarm-dialog-test.cjs
```

Verify each alarm behaviour in Plasma, including the sound preview, custom
message visibility and per-alarm overrides. The mock tests check dispatch
arguments, not actual notification delivery or playback.

Test an alarm first, then create a distant shutdown timer and verify that
`systemctl poweroff --when=show` does not show a new systemd schedule.
Use Remove timer and confirm the display returns to idle. Restart Plasma with
a distant timer active and confirm it is discarded. Save your work before
checking actual shutdown expiry: it is a real system action. When upgrading
from an older release that used logind scheduling, cancel any outstanding
shutdown before upgrading; the new version will not discover or cancel it.

The package has been structurally validated. The mock tests do not validate
QML loading, D-Bus marshalling, popup focus or stacking, settings persistence,
menu rendering, or actual alarm/shutdown/inhibition behaviour. These require
live verification on Plasma. Polkit policy may require authorization in some
circumstances.

## Credits and licensing

Chronos: https://github.com/Nomen-Luni/Chronos

Original Timer authors: Davide Bettio, Michael Abrahams, Fushan Wen, Łukasz Korbel, Bernhard Friedreich.

Adapted from KDE Timer, `kdeplasma-addons` 6.7.5:
https://invent.kde.org/plasma/kdeplasma-addons/-/tree/v6.7.5/applets/timer

Original copyright notices and applicable GPL license texts are retained.
New system API is GPL-3.0-or-later; the combined widget is distributed under
GPL-3.0-or-later. See LICENSES/ and individual file headers.
