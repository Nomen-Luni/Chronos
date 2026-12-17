/* SPDX-License-Identifier: GPL-3.0-or-later */
function validMinutes(value) {
    const minutes = Number(value)
    return Number.isInteger(minutes) && minutes >= 1 && minutes <= 525600 ? minutes : 0
}

function validClock(value) {
    const text = String(value)
    return /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(text) ? text : ""
}

function clockText(minutes) {
    return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0")
}

// The editor displays 1–12 with a separate period, but stores 0–23.
function displayHour(hour, twelveHour) {
    return twelveHour ? hour % 12 || 12 : hour
}

function storageHour(hour, twelveHour, pm) {
    return twelveHour ? hour % 12 + (pm ? 12 : 0) : hour
}

// Format the canonical stored time without changing the selected preset value.
function formatClock(value, format) {
    const text = validClock(value)
    if (!text || format !== "12") return text
    const hour = Number(text.slice(0, 2))
    return displayHour(hour, true) + ":" + text.slice(3) + (hour < 12 ? " am" : " pm")
}

// Next occurrence in local time; use calendar days rather than adding 24 hours.
function clockDeadline(value, now) {
    const text = validClock(value)
    if (!text) return NaN
    const hours = Number(text.slice(0, 2))
    const minutes = Number(text.slice(3))
    const target = new Date(now)
    target.setHours(hours, minutes, 0, 0)
    if (target.getTime() <= now) {
        target.setDate(target.getDate() + 1)
        target.setHours(hours, minutes, 0, 0)
    }
    return target.getTime()
}

// Round up if seconds are hidden so the display never reaches zero early.
// Presets call this with seconds hidden; active timers use the selected policy.
function formatTimer(remainingSeconds, secondsDisplay, timerFormat) {
    const showSeconds = secondsDisplay === "always"
    if (secondsDisplay !== "never" && !showSeconds && remainingSeconds < 60)
        return (timerFormat === "hours-minutes" ? String(remainingSeconds).padStart(2, "0") : remainingSeconds) + "s"

    const minutes = showSeconds ? Math.floor(remainingSeconds / 60) : Math.ceil(remainingSeconds / 60)
    const seconds = remainingSeconds % 60
    const pad = value => String(value).padStart(2, "0")
    if (timerFormat !== "hours-minutes")
        return minutes + "m" + (showSeconds ? pad(seconds) + "s" : "")

    const hours = Math.floor(minutes / 60)
    const minutePart = minutes % 60
    let text = (hours ? pad(hours) + "h" : "") + (minutePart ? pad(minutePart) + "m" : "")
    if (showSeconds) text += pad(seconds) + "s"
    return text || "00m"
}

// Right-align preset labels using the longest label in this submenu.
function padPresets(labels) {
    const width = labels.reduce((longest, label) => Math.max(longest, label.length), 0)
    return labels.map(label => label.padStart(width, " "))
}

// Sort a copy by duration or time of day, independently of display formatting.
// Invalid presets remain at the end so they can still be corrected or removed.
function sortedPresets(values, clock, descending) {
    function sortKey(value) {
        if (!clock) return validMinutes(value) || -1
        const time = validClock(value)
        return time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) : -1
    }
    return Array.from(values || []).sort((a, b) => {
        const left = sortKey(a)
        const right = sortKey(b)
        if (left < 0) return right < 0 ? 0 : 1
        if (right < 0) return -1
        return descending ? right - left : left - right
    })
}

// Keep the first occurrence of each stored time; return later row indices.
function duplicatePresetIndices(values, clock) {
    const seen = new Set()
    const duplicates = []
    values.forEach((value, index) => {
        const canonical = clock ? validClock(value) : validMinutes(value)
        const key = canonical ? "valid:" + canonical : "invalid:" + String(value)
        if (seen.has(key)) duplicates.push(index)
        else seen.add(key)
    })
    return duplicates
}
