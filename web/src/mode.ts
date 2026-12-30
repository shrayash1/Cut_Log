/** Which build this is. */
export const DEMO = import.meta.env.MODE === 'demo'
/** Published as the person's claude.ai artifact: its database holds the diary and Claude answers. */
export const ARTIFACT = import.meta.env.MODE === 'artifact'
