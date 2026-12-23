// SPDX-License-Identifier: GPL-3.0-or-later
.pragma library

// Preserve the configured order, inserting newly added sleep modes before shutdown.
function validatedOrder(order) {
    const defaults = ["alarm-clock", "alarm-timer", "sleep-clock", "sleep-timer", "clock", "timer"]
    const values = Array.from(order || [])
    if (values.length === defaults.length && defaults.every(mode => values.includes(mode))) return values
    const previous = ["alarm-clock", "alarm-timer", "clock", "timer"]
    if (values.length === previous.length && previous.every(mode => values.includes(mode))) {
        const index = values.findIndex(mode => mode === "clock" || mode === "timer")
        values.splice(index, 0, "sleep-clock", "sleep-timer")
        return values
    }
    return defaults
}

function move(order, index, delta) {
    const values = validatedOrder(order)
    const other = index + delta
    if (index < 0 || index >= values.length || other < 0 || other >= values.length) return values
    const old = values[index]
    values[index] = values[other]
    values[other] = old
    return values
}

// Build the left-click menu order, including display-off placement.
function popupOrder(order, position) {
    const modes = validatedOrder(order)
    return position === "bottom"
        ? modes.concat(["display-separator", "display-off"])
        : ["display-off", "display-separator"].concat(modes)
}
