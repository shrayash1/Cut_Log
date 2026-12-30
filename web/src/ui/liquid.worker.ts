/** Runs the tab bar's liquid away from the page, so drawing a heavy page never holds it up. */
import { type Message, runLiquid } from './liquid'
type In = { canvas: OffscreenCanvas; now: Message[] } | Message
const scope = self as unknown as { onmessage: (e: MessageEvent<In>) => void; postMessage: (m: 'ready' | 'drawn') => void; requestAnimationFrame?: unknown }
let send: ((m: Message) => void) | undefined
scope.onmessage = ({ data }) => {
  if ('canvas' in data) { send = runLiquid(data.canvas); data.now.forEach(send); scope.postMessage('drawn') } else send?.(data)
}
if (scope.requestAnimationFrame) scope.postMessage('ready')
