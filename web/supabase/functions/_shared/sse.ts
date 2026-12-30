/** Server-sent events, read and written the same way by the AI providers, our server and the app. */
export async function* events(body: ReadableStream<Uint8Array>): AsyncGenerator<any> {
  const reader = body.getReader(), dec = new TextDecoder()
  let buf = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      buf += done ? dec.decode() + '\n' : dec.decode(value, { stream: true })
      const lines = buf.split('\n'); buf = lines.pop()!
      for (const l of lines) {
        const d = l.startsWith('data:') ? l.slice(5).trim() : ''
        if (d && d !== '[DONE]') yield JSON.parse(d)
      }
      if (done) return
    }
  } finally { void reader.cancel().catch(() => {}) }
}
/** Answers with progress events and then the final value. Errors after the start travel as an event, by code only. */
export function streamed(headers: Record<string, string>, run: (emit: (e: unknown) => void) => Promise<unknown>) {
  const enc = new TextEncoder()
  let open = true
  return new Response(new ReadableStream<Uint8Array>({
    async start(c) {
      // someone who closes the app mid-answer must not turn into a server error
      const emit = (e: unknown) => { if (open) try { c.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`)) } catch { open = false } }
      try { emit(await run(emit)) } catch (e) { emit({ error: (e as { code?: string }).code ?? 'unavailable' }) }
      if (open) try { c.close() } catch { /* already closed by the reader */ }
    },
    cancel() { open = false },
  }), { headers: { ...headers, 'content-type': 'text/event-stream', 'cache-control': 'no-store' } })
}
