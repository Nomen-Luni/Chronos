// SPDX-License-Identifier: GPL-3.0-or-later
.pragma library

// Accept a complete, valid order; otherwise use the default order.
function validatedOrder(order) {
    const defaults = ["alarm-clock", "alarm-timer", "clock", "timer"]
    const values = Array.from(order || [])
    return values.length === defaults.length && defaults.every(mode => values.includes(mode))
        ? values : defaults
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
