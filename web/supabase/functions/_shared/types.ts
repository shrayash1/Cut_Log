export interface Usage { tokensIn: number; tokensOut: number }
export interface AIRequest {
  system: string
  messages: { role: 'user' | 'assistant'; text: string }[]
  image?: { mime: string; base64: string }
  /** JSON Schema for the reply; omit for plain text */
  schema?: Record<string, unknown>
  maxTokens: number
}
export interface AIReply { text: string; usage: Usage }
export interface Provider {
  name: string; model: string
  /** `onText` gets everything written so far, each time there is more. A provider that can't stream calls it once. */
  complete(r: AIRequest, signal: AbortSignal, onText?: (soFar: string) => void): Promise<AIReply>
}
export class ProviderError extends Error {
  constructor(message: string, public retryable: boolean) { super(message) }
}
export type Fetch = typeof fetch
export type Env = (name: string) => string | undefined

export type Method = 'raw' | 'boiled' | 'steamed' | 'grilled' | 'baked' | 'fried' | 'stewed' | 'unknown'
export interface Detected {
  name: string
  /** short generic phrase for a food-composition database */
  search: string
  grams: number; gramsMin: number; gramsMax: number
  method: Method
  confidence: number
  /** hidden or guessed, such as cooking oil: the app asks the user to confirm */
  uncertain: boolean
}
export interface ScanResult { dish: string; items: Detected[]; question: string }
