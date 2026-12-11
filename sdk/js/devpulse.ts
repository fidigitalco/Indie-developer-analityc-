/**
 * DevPulse SDK for JavaScript and TypeScript (browsers, React Native, Node 18+).
 *
 * Copy this file into your app. It has no dependencies: it uses fetch and batches events and
 * logs, flushing every few seconds and when the page is hidden. Every method is safe to call
 * before identify() — data is then sent without a user.
 *
 *   const devpulse = new DevPulse({ endpoint: 'https://your-devpulse.example.com/api/ingest/v1', key: 'dpk_…' })
 *   devpulse.identify('user-123', { email: 'a@b.c', source: 'instagram', premium: { active: true, source: 'store' } })
 *   devpulse.track('session_start')
 *   devpulse.log('error', 'Upload failed', { context: 'upload', data: { status: 500 } })
 *   devpulse.crash(error)
 *   devpulse.feedback('The app freezes', { category: 'bug', rating: 2 })
 *
 * The ingest key only allows adding data to its application, so it is safe to ship in the app.
 */

export type Platform = 'ios' | 'android' | 'web'
export type Level = 'debug' | 'info' | 'warning' | 'error'

export interface DevPulseOptions {
  endpoint: string
  key: string
  platform?: Platform
  appVersion?: string
  device?: string
  /** Milliseconds between automatic flushes of queued events and logs. */
  flushInterval?: number
  /** Catch uncaught errors and unhandled promise rejections in browsers. */
  captureErrors?: boolean
}

export interface IdentifyTraits {
  email?: string
  name?: string
  auth_provider?: string
  country?: string
  language?: string
  source?: string
  campaign?: string
  premium?: { active: boolean; source?: 'store' | 'grant' | 'trial'; until?: string }
  properties?: Record<string, unknown>
}

type Json = Record<string, unknown>

export class DevPulse {
  private opts: Required<Omit<DevPulseOptions, 'device'>> & { device: string }
  private userId: string | undefined
  private events: Json[] = []
  private logs: Json[] = []
  private timer: ReturnType<typeof setInterval> | undefined

  constructor(options: DevPulseOptions) {
    this.opts = {
      platform: 'web',
      appVersion: '',
      device: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 120) : '',
      flushInterval: 5000,
      captureErrors: true,
      ...options,
      endpoint: options.endpoint.replace(/\/$/, ''),
    }
    this.timer = setInterval(() => void this.flush(), this.opts.flushInterval)
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') void this.flush()
      })
      if (this.opts.captureErrors) {
        window.addEventListener('error', (e) => this.crash(e.error ?? e.message))
        window.addEventListener('unhandledrejection', (e) => this.crash(e.reason))
      }
    }
  }

  private context(): Json {
    return {
      user_id: this.userId,
      platform: this.opts.platform,
      app_version: this.opts.appVersion,
      device: this.opts.device,
    }
  }

  private async send(path: string, body: Json): Promise<void> {
    try {
      await fetch(`${this.opts.endpoint}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-DevPulse-Key': this.opts.key },
        body: JSON.stringify({ ...this.context(), ...body }),
        keepalive: true,
      })
    } catch {
      // Analytics must never break the app; data is dropped when offline.
    }
  }

  /** Who is using the app. Call on sign-in and whenever traits change (e.g. premium status). */
  identify(userId: string, traits: IdentifyTraits = {}): Promise<void> {
    this.userId = userId
    return this.send('/identify', { user_id: userId, ...traits })
  }

  /** Forget the user (on sign-out). */
  reset(): void {
    void this.flush()
    this.userId = undefined
  }

  /** Record an event. `session_start` also counts a session for the user. */
  track(name: string, properties: Json = {}): void {
    this.events.push({ name, properties, ts: new Date().toISOString() })
    if (this.events.length >= 100) void this.flush()
  }

  log(level: Level, message: string, extra: { context?: string; data?: Json } = {}): void {
    this.logs.push({ level, message: message.slice(0, 4000), context: extra.context ?? '', data: extra.data ?? {}, ts: new Date().toISOString() })
    if (this.logs.length >= 100) void this.flush()
  }

  crash(error: unknown): Promise<void> {
    const err = error instanceof Error ? error : new Error(String(error))
    return this.send('/crash', {
      message: `${err.name}: ${err.message}`.slice(0, 4000),
      stack_trace: (err.stack ?? '').slice(0, 32000),
      ts: new Date().toISOString(),
    })
  }

  feedback(
    message: string,
    extra: { category?: 'bug' | 'idea' | 'question' | 'praise' | 'other'; email?: string; rating?: 1 | 2 | 3 | 4 | 5 } = {},
  ): Promise<void> {
    return this.send('/feedback', { message, ...extra })
  }

  /** Register a Firebase Cloud Messaging token so the app can receive DevPulse notifications. */
  registerPushToken(token: string): Promise<void> {
    if (!this.userId) return Promise.resolve()
    return this.send('/push-token', { token })
  }

  /** The user deleted their account: DevPulse erases their personal data. */
  deleteUser(reason = '', note = ''): Promise<void> {
    if (!this.userId) return Promise.resolve()
    const userId = this.userId
    this.userId = undefined
    return this.send('/delete-user', { user_id: userId, reason, note })
  }

  async flush(): Promise<void> {
    const events = this.events.splice(0, 100)
    const logs = this.logs.splice(0, 100)
    await Promise.all([
      events.length ? this.send('/events', { events }) : undefined,
      logs.length ? this.send('/logs', { logs }) : undefined,
    ])
  }

  close(): Promise<void> {
    if (this.timer) clearInterval(this.timer)
    return this.flush()
  }
}
