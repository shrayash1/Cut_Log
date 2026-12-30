import { events } from '../../supabase/functions/_shared/sse.ts'

export type ApiCode = 'offline' | 'daily_limit' | 'slow_down' | 'budget' | 'bad_image' | 'too_large' | 'not_configured' | 'unavailable' | 'ai_unavailable' | 'sign_in' | 'bad_request' | 'bad_key' | 'quota' | 'claude_off' | 'claude_limit' | 'refused'
export class ApiError extends Error { constructor(public code: ApiCode) { super(code) } }

/** Reads an answer that arrives in pieces: `on` gets the progress, the return value is the finished result. */
export async function live<T>(res: Response, on: (e: any) => void): Promise<T> {
  let last: T | undefined
  try {
    for await (const e of events(res.body!)) { if (e.error) throw new ApiError(e.error); if ('result' in e) last = e as T; else on(e) }
  } catch (e) { throw e instanceof ApiError ? e : new ApiError('unavailable') }
  if (last === undefined) throw new ApiError('unavailable')
  return last
}
