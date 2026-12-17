/* SPDX-License-Identifier: GPL-3.0-or-later */
import QtCore
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as QQC2
import QtQuick.Dialogs as Dialogs
import QtMultimedia
import org.kde.kirigami as Kirigami
import org.kde.kcmutils as KCM

KCM.SimpleKCM {
    id: page
    font: Kirigami.Theme.fixedWidthFont
    property string cfg_alarmBehaviour: "both"
    property string cfg_alarmSound: ""
    readonly property bool soundEnabled: cfg_alarmBehaviour !== "notification"
    onSoundEnabledChanged: if (!soundEnabled && preview) preview.stop()

    ColumnLayout {
        spacing: Kirigami.Units.smallSpacing
        QQC2.Label { text: i18n("Alarm behaviour:") }
        AlarmBehaviourCombo {
            behaviour: page.cfg_alarmBehaviour
            Layout.alignment: Qt.AlignLeft
            onActivated: page.cfg_alarmBehaviour = currentValue
        }
        QQC2.Label {
            text: i18n("Alarm sound:")
            Layout.topMargin: Kirigami.Units.gridUnit
            enabled: page.soundEnabled
        }
        RowLayout {
            enabled: page.soundEnabled
            Layout.fillWidth: true
            QQC2.TextField {
                text: page.cfg_alarmSound ? decodeURIComponent(page.cfg_alarmSound.split("/").pop()) : ""
                placeholderText: i18n("Default")
                readOnly: true
                Layout.fillWidth: true
                Accessible.name: i18n("Alarm sound")
                QQC2.ToolTip.visible: hoveredHandler.hovered && page.cfg_alarmSound !== ""
                QQC2.ToolTip.text: page.cfg_alarmSound
                HoverHandler { id: hoveredHandler }
            }
            QQC2.Button {
                text: preview.playbackState === MediaPlayer.PlayingState ? i18n("Stop") : i18n("Play")
                icon.name: preview.playbackState === MediaPlayer.PlayingState ? "media-playback-stop" : "media-playback-start"
                Accessible.name: preview.playbackState === MediaPlayer.PlayingState ? i18n("Stop alarm sound preview") : i18n("Preview alarm sound")
                onClicked: {
                    if (preview.playbackState === MediaPlayer.PlayingState) preview.stop()
                    else { previewError.text = ""; preview.playSound(page.cfg_alarmSound) }
                }
            }
            QQC2.Button {
                text: i18n("Choose...")
                onClicked: {
                    const folders = StandardPaths.locateAll(StandardPaths.GenericDataLocation, "sounds", StandardPaths.LocateDirectory)
                    const systemFolder = folders.find(folder => folder.toString() === "file:///usr/share/sounds")
                    soundDialog.currentFolder = systemFolder || folders[0] || StandardPaths.writableLocation(StandardPaths.HomeLocation)
                    soundDialog.open()
                }
            }
            QQC2.Button {
                text: i18n("Reset")
                icon.name: "edit-clear"
                enabled: page.cfg_alarmSound !== ""
                onClicked: { preview.stop(); previewError.text = ""; page.cfg_alarmSound = "" }
            }
        }
        QQC2.Label {
            id: previewError
            visible: text !== "" && page.soundEnabled
            wrapMode: Text.WordWrap
            Layout.fillWidth: true
        }
    }
    AlarmPlayer {
        id: preview
        onErrorOccurred: (error, errorString) => previewError.text = errorString
    }
    Dialogs.FileDialog {
        id: soundDialog
        title: i18n("Choose alarm sound")
        nameFilters: [i18n("Audio files (*.wav *.ogg *.oga *.opus *.mp3 *.flac *.m4a *.aac)"), i18n("All files (*)")]
        onAccepted: { preview.stop(); previewError.text = ""; page.cfg_alarmSound = selectedFile.toString() }
    }
}
