/** Preview only: lets the in-memory database run its steps back to back. Browsers hold repeated timers to 4 ms each. */
const waiting: (() => void)[] = [], c = new MessageChannel()
c.port1.onmessage = () => waiting.shift()?.()
Object.assign(globalThis, { setImmediate: (f: () => void) => { waiting.push(f); c.port2.postMessage(0) } })
