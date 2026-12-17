/* Editor styling adapted from KDE qqc2-desktop-style SpinBox.qml.
 * SPDX-FileCopyrightText: 2017 Marco Martin <mart@kde.org>
 * SPDX-FileCopyrightText: 2017 The Qt Company Ltd.
 * SPDX-License-Identifier: GPL-3.0-or-later */
import QtQuick
import QtQuick.Controls as QQC2
import QtQuick.Templates as T
import org.kde.kirigami as Kirigami

QQC2.SpinBox {
    id: control
    property int minimumDigits: 2
    signal editingAccepted()

    editable: true
    live: false
    focusPolicy: Qt.WheelFocus
    // Allow incomplete non-negative integers, including an empty field.
    // Clamp non-empty input immediately; leave zero-padding until commit.
    validator: RegularExpressionValidator { regularExpression: /[0-9]*/ }
    textFromValue: value => String(value).padStart(minimumDigits, "0")
    valueFromText: (text, locale) => {
        if (!text.trim()) return control.value
        try {
            const number = Number.fromLocaleString(locale, text)
            return Number.isFinite(number) ? number : control.value
        } catch (error) {
            return control.value
        }
    }

    // KDE's desktop style normally writes value on every textEdited signal.
    // Supply a plain template editor so Qt's native live:false can do its job.
    contentItem: T.TextField {
        TextMetrics {
            id: maximumText
            font: control.font
            text: control.textFromValue(control.to, control.locale)
        }
        implicitWidth: Math.max(maximumText.width + 2, Math.ceil(contentWidth)) + leftPadding + rightPadding
        implicitHeight: Math.ceil(contentHeight) + topPadding + bottomPadding
        z: 2
        font: control.font
        palette: control.palette
        text: control.displayText
        color: Kirigami.Theme.textColor
        selectionColor: Kirigami.Theme.highlightColor
        selectedTextColor: Kirigami.Theme.highlightedTextColor
        selectByMouse: true
        hoverEnabled: false
        verticalAlignment: Qt.AlignVCenter
        readOnly: !control.editable
        validator: control.validator
        inputMethodHints: control.inputMethodHints
        Accessible.name: control.Accessible.name
        Accessible.description: control.Accessible.description
        onTextEdited: {
            if (!text.length) return
            const number = Number(text)
            const bounded = Math.max(control.from, Math.min(control.to, number))
            if (number !== bounded) {
                // Edit the buffer without breaking its displayText binding.
                remove(0, length)
                insert(0, String(bounded))
                cursorPosition = length
            }
        }
        onAccepted: control.editingAccepted()
    }
}
