/** A person's own AI key, if they connect one. It is kept in this device's secure store only: never synced, exported or logged. */
export type AiName = 'gemini' | 'openai' | 'anthropic'
export interface OwnAi { provider: AiName; key: string }
export interface Store { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<unknown>; removeItem(k: string): Promise<unknown> }
const AT = 'cutlog.ai'
export const AI: Record<AiName, { name: string; getKey: string; note: string }> = {
  gemini: { name: 'Gemini', getKey: 'https://aistudio.google.com/apikey', note: 'Google gives a free allowance. On it, Google may use what you send, photos included, to improve its products.' },
  openai: { name: 'ChatGPT', getKey: 'https://platform.openai.com/api-keys', note: 'OpenAI bills each use to your API account. A ChatGPT subscription does not cover it.' },
  anthropic: { name: 'Claude', getKey: 'https://console.anthropic.com/settings/keys', note: 'Anthropic bills each use to your API account. A Claude subscription does not cover it.' },
}
export async function loadKey(store: Store): Promise<OwnAi | null> {
  try {
    const v = JSON.parse((await store.getItem(AT)) ?? 'null') as Partial<OwnAi> | null
    return v && v.provider! in AI && typeof v.key === 'string' && v.key ? { provider: v.provider!, key: v.key } : null
  } catch { return null }
}
export const saveKey = (store: Store, own: OwnAi) => store.setItem(AT, JSON.stringify({ provider: own.provider, key: own.key.trim() }))
export const forgetKey = (store: Store) => store.removeItem(AT)
