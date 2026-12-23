# Chronos

![preview.png](./preview.png)

A customisable alarm, scheduled sleep and shutdown widget for KDE Plasma 6, allowing you to schedule events at a specified time or after a countdown directly from the panel popup.

Chronos is based on the [KDE Timer widget](https://invent.kde.org/plasma/kdeplasma-addons/-/tree/v6.7.5/applets/timer) from `kdeplasma-addons` 6.7.5. Many thanks to the original authors for the original widget and for making its source code available.

Chronos extends the functionality of the original Timer widget, including:

- Alarms, scheduled sleep and shutdowns in both absolute-time and countdown modes.
- Customisable time and countdown presets, display formats and scheduling menus.
- Alarm notifications and a bundled alarm sound, with support for system sounds and custom audio files.
- Optional large clock face with pinning and custom display colour.
- Automatic sleep inhibition while a timer is active, with optional display sleep on activation or during an active timer.
- Optional advance shutdown and sleep notifications with OK and Cancel actions, display wake and audible warning.

## AI Usage Statement

Chronos was made using ChatGPT. Whilst design decisions (code as well as functionality) were made by a human, GPT implemented all the code changes.

## Installation

### Requirements

- KDE Plasma 6.6 or later (declared minimum).
- `kpackagetool6` (for command-line installation).
- systemd-logind and PowerDevil.
- Plasma's workspace D-Bus QML module, KDE's notification module and Plasma5Support.
- Qt Multimedia and a working audio backend (for alarm sounds).
- `kscreen-doctor` with Wayland DPMS support (for optional display power-off and wake).

Developed and tested on KDE Plasma 6.7.5. Compatibility with earlier Plasma 6 versions has not been extensively tested. No compilation or changes to sudoers are required.

### Method 1: From the KDE Store via Plasma

If Chronos is available on the KDE Store:

1. Right-click your panel and select 'Add or Manage Widgets…'
2. Click 'Get New' in the Widgets page.
3. Select 'Download New Widgets.'
4. Search for 'Chronos'.
5. Click Install.
6. Click 'Add or Manage Widgets' and click on Chronos to add it to the panel.

### Method 2: Install from a .plasmoid package

1. Download an installation ZIP from [GitHub Releases](https://github.com/Nomen-Luni/Chronos/releases), if available, and rename its extension to `.plasmoid` if required by the file picker, or create a package from the repository folder:

   ```bash
   zip -r Chronos.plasmoid metadata.json contents/ LICENSES/ README.md
   ```

2. Open System Settings or right-click your desktop / panel and select 'Add or Manage Widgets…'

3. Click 'Get New' in the Widgets page.

4. Select 'Install Widget from Local File...'

5. Select the package file and confirm installation.

6. Alternatively, install the release ZIP from the terminal (substitute the downloaded release filename):

   ```bash
   	kpackagetool6 -t Plasma/Applet -i Chronos-0.1.78.plasmoid
   ```

Use `-u` instead of `-i` to upgrade an existing installation.

### Method 3: Install from the source directory

1. Open your terminal in the Chronos repository folder.

2. Install the widget using kpackagetool6:

   ```bash
   kpackagetool6 -t Plasma/Applet -i .
   ```

3. To update after modifying or pulling new changes:

   ```bash
   kpackagetool6 -t Plasma/Applet -u .
   ```

   If Plasma doesn’t reload the applet immediately, either log out and back in or restart Plasma Shell with:

   ```bash
   systemctl --user restart plasma-plasmashell.service
   ```

4. Add Chronos to your panel or desktop from the Widgets page. The original KDE Timer widget remains unaffected.

## Usage

The panel shows the clock icon while idle, the alarm bell icon while running an alarm, a suspend icon during a sleep timer, and a shutdown icon during a shutdown timer. Left-click Chronos's panel icon to open the scheduling menu:

- **Alarm (time):** Activate an alarm at a specified time.
- **Alarm (countdown):** Activate an alarm after a specified delay.
- **Sleep (time):** Suspend the computer at a specified time.
- **Sleep (countdown):** Suspend the computer after a specified delay.
- **Shutdown (time):** Shut down the computer at a specified time.
- **Shutdown (countdown):** Shut down the computer after a specified delay.

The two Sleep options are hidden by default. Enable them in **Configure Chronos… → Menu**.

Select a preset or **Custom…** to enter a time or delay (in whole minutes). If a specified time has already passed today, the event is scheduled for tomorrow. Custom alarms also allow you to override the default alarm behaviour and enter an optional message.

Select **Sleep display on activation** to turn off the display when starting a timer, without suspending the computer or explicitly locking the screen.

Whilst a timer is active, select **Show clock face** to open the large clock display, **Sleep display now** to turn off the display after the configured delay, or **Cancel alarm**, **Cancel sleep** or **Cancel shutdown**, as appropriate, to cancel the event. The clock face can be pinned to keep it open when it loses focus. Closing it does not cancel the timer. Completed alarm notifications can be dismissed using the **Dismiss** button or the standard close button.

Power timers can show a warning notification before expiry. Select **Cancel shutdown** or **Cancel sleep** on the notification to remove the scheduled event. Select **OK** to dismiss the warning and stop any Chronos warning sound without cancelling the timer. The warning does not delay the scheduled power action.

### Important notes

- Chronos supports one active alarm, sleep or shutdown timer at a time, shared by widget instances within the same Plasma QML engine. Restarting Plasma or removing the last widget discards the timer.
- Sleep inhibition is checked once after activation. Chronos warns if protection cannot be confirmed but leaves the timer active. Subsequent loss of inhibition is not monitored.
- Timers work when the display is asleep, but not while the computer is suspended or hibernating. Chronos cannot wake the computer; an overdue event is processed on resume if the timer is still active.
- Shutdowns require appropriate system permissions. Failed shutdowns are reported and are not retried automatically. Save your work before scheduling a shutdown.
- Scheduled sleep respects system-level sleep inhibitors. Applications that merely prevent automatic sleep due to inactivity should not interfere. Chronos checks whether suspension is supported and permitted when the timer is set, but permissions and inhibitors may change before it expires. A rejected suspend request is reported and not retried. Actual suspension and successful resume depend on the underlying operating system and hardware.

## Configuration

Right-click Chronos's panel icon and select **Configure Chronos…**. Each instance can be configured independently.

- **General:**

  - **Time display format:** Choose `24 hour` or `12 hour` (default, with am/pm).

  - **Countdown display format:** Choose `Hours and minutes` (e.g. `01h05m`) or `Minutes` (default). Zero-valued hour or minute fields are omitted in hours-and-minutes mode.

  - **Display seconds for countdowns:** Choose `Always`, `Never` (round up to the next minute) or `When <1 minute remains` (default).

  - **Sleep display on activation - default value:** Choose `Remember last` (default, initially unchecked), `Sleep (checked)` or `Do not sleep (unchecked)` to set the initial state of the popup checkbox. The selection can be overridden in the popup.

  - **Delay before initiating display sleep:** Set the delay in milliseconds (0–10000, default 1000) to allow user input to settle before the display turns off. This applies to both display sleep on activation and **Sleep display now**.

  - **Taskbar icon and time colour:** Select **Choose...** to recolour both the panel icon and timer text, or **Use theme default.** to restore their theme colours.

- **Clock face:**

  - **Show large clock face on activation:** Open the large clock face when starting a timer, unless display sleep is selected. Disabled by default.

  - **Clock face pinned on creation of new timer:** Pin the clock face for each new timer, even if the face is opened manually later. Disabled by default.

  - **Clock display colour:** Select **Choose...** to change the colour of the large clock digits, or **Use theme default.** to restore the theme colour.

- **Alarm:**

  - **Alarm behaviour:** Choose `Notification and sound` (default), `Notification only` or `Sound only`. Preset alarms use this setting; custom alarms can override it individually. Sound only hides the message field in custom alarm dialogs.

  - **Alarm sound:** Displays the selected audio filename, or `Default` for the bundled chime. Select **Play** to preview the sound, **Choose...** to select a different sound or **Reset** to restore the bundled sound. The file picker opens in the system sounds directory when available, but you can browse to any audio file. Custom audio files are referenced in place, not copied. Sound controls are disabled when `Notification only` is selected.

  - Changes to alarm behaviour and sound do not affect already scheduled alarms. Notifications remain subject to Plasma's notification settings, whilst alarm audio is played independently.

- **Countdown presets:**

  - Select **Add preset** in the page header to create a preset (initially 15 minutes). The default list contains 15, 30, 45 and 60 minutes.

  - Edit each delay in minutes or hours and minutes, according to the selected countdown display format. Use `Minutes` mode to edit delays exceeding 99 hours 59 minutes.

  - **Popup menu order:** Choose `Delay (low to high)` (default) or `Delay (high to low)`.

  - Select **Sort** to sort the list after editing, or use the delete button to remove a preset. Sorting and saving remove duplicate entries. All three countdown menus share these presets.

- **Time presets:**

  - Select **Add preset** in the page header to create a preset (initially 08:00). The list is empty by default.

  - Edit each time using the selected 12- or 24-hour display format.

  - **Popup menu order:** Choose `Time (early to late)` (default) or `Time (late to early)`.

  - Select **Sort** to sort the list after editing, or use the delete button to remove a preset. Sorting and saving remove duplicate entries. All three absolute-time menus share these presets.

- **Menu:**

  - **Sleep display on activation:** Choose `At top` (default), `At bottom` or `Hidden` to position or hide the checkbox in the popup. Choosing Hidden also hides **Sleep display now** while a timer is active, without forgetting the checkbox’s selected state.

  - Use the checkboxes to show or hide the six scheduling options. Sleep (time) and Sleep (countdown) are unchecked by default. At least one option must remain enabled.

  - Use the up and down arrow buttons to change the order of the scheduling options. Hidden options retain their positions. Hiding an option does not cancel an existing timer.

- **Power notification:**

  - **Notify prior to sleep or shutdown:** Enabled by default; alarms are unaffected.
  - **Notification advance warning period:** 10–600 seconds (30 by default). If the selected timer is shorter than the warning period when started, no advance notification is scheduled.
  - **Wake display for notification:** Enabled by default; requests display wake when the warning is sent.
  - **Notification audible alarm:** Choose the default system notification sound (default), configured alarm sound, or None. System-sound playback depends on the notification service and system preferences.

  The warning settings are captured at timer activation. Disabling notifications retains the other warning settings.

Select **Apply** or **OK** to save your changes. Preset lists are saved in the selected sort order; **Custom…** remains available even if all presets are removed.

## Uninstallation

Cancel any active timer before uninstalling Chronos.

### Method 1: Via GUI

1. Open **Add or Manage Widgets…**

2. Select the **Uninstallable** filter, locate Chronos and uninstall it.

### Method 2: Via commandline

Remove all Chronos instances from your panels or desktop, then run:

```bash
kpackagetool6 -t Plasma/Applet -r nomenluni.chronos
```

## Design

See [Design.md](Design.md) for the architecture, design decisions and development tests.

## Testing

Test an alarm first, including the selected alarm behaviour, sound preview and cancellation. A distant shutdown timer should not create a new systemd shutdown schedule (`systemctl poweroff --when=show`). Enable the two Sleep options and test cancellation and actual suspend expiry on a system with working suspend. Test the advance warning's OK and Cancel actions, disabled notification, and a warning period longer than the selected duration. Save your work before testing actual shutdown or suspend expiry. Mock-based development tests and their limitations are described in [Design.md](Design.md).

## Authors

- Developed and maintained by **nomen luni**.

- Based on the original codebase of [KDE Timer](https://invent.kde.org/plasma/kdeplasma-addons/-/tree/v6.7.5/applets/timer) by **Davide Bettio, Michael Abrahams, Fushan Wen, Łukasz Korbel and Bernhard Friedreich**.

## Source code

[GitHub repository](https://github.com/Nomen-Luni/Chronos)

## Licence

GPL-3.0-or-later.

Complete copies of the applicable GPL licence texts are included in [LICENSES](LICENSES/). Original copyright notices and licences are retained; see the individual source file headers.
