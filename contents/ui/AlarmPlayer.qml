/* SPDX-License-Identifier: GPL-3.0-or-later */
import QtQuick
import QtMultimedia

MediaPlayer {
    audioOutput: AudioOutput {}
    function playSound(file) {
        stop()
        source = file || Qt.resolvedUrl("../sounds/alarm.wav")
        position = 0
        play()
    }
}
