/** Open sheets, newest last, so Android's back button closes the top one. */
const stack: (() => void)[] = []
export function pushOverlay(close: () => void) { stack.push(close); return () => { const i = stack.lastIndexOf(close); if (i >= 0) stack.splice(i, 1) } }
export function closeTop() { const f = stack.at(-1); f?.(); return !!f }
