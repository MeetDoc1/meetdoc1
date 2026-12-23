export interface CallScreenshotSchedulerOptions {
  firstDelayMinMs?: number
  firstDelayMaxMs?: number
  intervalMinMs?: number
  intervalMaxMs?: number
  retryDelayMs?: number
  maxConsecutiveRetries?: number
  inFlightTimeoutMs?: number
  rand?: () => number
  onCapture: () => Promise<boolean>
  onStatusChange?: (capturedCount: number, nextDelayMs: number | null) => void
}

/**
 * Independent, background-tab-resilient random interval scheduler for web
 * consultation proof screenshots.
 *
 * Uses an inline Blob Web Worker for timing when available so Chrome does NOT
 * throttle screenshot intervals while the doctor switches tabs or windows.
 * Falls back transparently to `window.setTimeout` in environments without
 * Web Workers (e.g. jsdom unit tests).
 */
export class CallScreenshotScheduler {
  private readonly firstDelayMinMs: number
  private readonly firstDelayMaxMs: number
  private readonly intervalMinMs: number
  private readonly intervalMaxMs: number
  private readonly retryDelayMs: number
  private readonly maxConsecutiveRetries: number
  private readonly inFlightTimeoutMs: number
  private readonly rand: () => number
  private readonly onCapture: () => Promise<boolean>
  private readonly onStatusChange?: (capturedCount: number, nextDelayMs: number | null) => void

  private running = false
  private disposed = false
  private inFlight = false
  private lastIntervalMs = -1
  private consecutiveRetries = 0
  private capturedCount = 0
  private nextDueAtMs: number | null = null
  private timeoutId: number | null = null
  private watchdogId: number | null = null
  private worker: Worker | null = null
  private workerUrl: string | null = null

  constructor(options: CallScreenshotSchedulerOptions) {
    this.firstDelayMinMs = options.firstDelayMinMs ?? 10_000
    this.firstDelayMaxMs = options.firstDelayMaxMs ?? 20_000
    this.intervalMinMs = options.intervalMinMs ?? 45_000
    this.intervalMaxMs = options.intervalMaxMs ?? 120_000
    this.retryDelayMs = options.retryDelayMs ?? 8_000
    this.maxConsecutiveRetries = options.maxConsecutiveRetries ?? 4
    this.inFlightTimeoutMs = options.inFlightTimeoutMs ?? 18_000
    this.rand = options.rand ?? Math.random
    this.onCapture = options.onCapture
    this.onStatusChange = options.onStatusChange
  }

  getCapturedCount(): number {
    return this.capturedCount
  }

  pickNextIntervalMs(isFirst = false): number {
    const r = () => Math.min(0.999999, Math.max(0, this.rand()))
    if (isFirst) {
      const span = Math.max(0, this.firstDelayMaxMs - this.firstDelayMinMs)
      return this.firstDelayMinMs + Math.floor(r() * (span + 1))
    }

    const span = Math.max(0, this.intervalMaxMs - this.intervalMinMs)
    if (span === 0) return this.intervalMinMs

    let candidate = this.intervalMinMs + Math.floor(r() * (span + 1))
    if (this.lastIntervalMs > 0 && span >= 20_000) {
      for (let attempt = 0; attempt < 5; attempt++) {
        if (Math.abs(candidate - this.lastIntervalMs) >= 10_000) break
        candidate = this.intervalMinMs + Math.floor(r() * (span + 1))
      }
    }
    this.lastIntervalMs = candidate
    return candidate
  }

  start(initialDelayMs?: number): void {
    if (this.disposed) return
    if (this.running) {
      if (initialDelayMs !== undefined && this.capturedCount === 0 && !this.inFlight) {
        this.scheduleAfter(initialDelayMs)
      }
      return
    }
    this.running = true
    this.consecutiveRetries = 0
    this.initWorker()
    const delay = initialDelayMs ?? this.pickNextIntervalMs(true)
    this.scheduleAfter(delay)
  }

  triggerSoonIfNoCaptureYet(delayMs = 2_500): void {
    if (!this.running || this.disposed || this.capturedCount > 0 || this.inFlight) return
    if (this.nextDueAtMs === null || this.nextDueAtMs - Date.now() > delayMs) {
      this.scheduleAfter(delayMs)
    }
  }

  stop(): void {
    this.running = false
    this.clearTimers()
    this.nextDueAtMs = null
    this.terminateWorker()
    this.onStatusChange?.(this.capturedCount, null)
  }

  dispose(): void {
    this.disposed = true
    this.stop()
  }

  private initWorker(): void {
    if (
      this.worker ||
      typeof Worker === 'undefined' ||
      typeof Blob === 'undefined' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      return
    }
    try {
      const code = `
        let timer = null;
        self.onmessage = (e) => {
          const msg = e.data || {};
          if (msg.type === 'schedule') {
            if (timer !== null) clearTimeout(timer);
            timer = setTimeout(() => {
              timer = null;
              self.postMessage({ type: 'tick' });
            }, Math.max(0, msg.delayMs || 0));
          } else if (msg.type === 'cancel') {
            if (timer !== null) {
              clearTimeout(timer);
              timer = null;
            }
          }
        };
      `
      const blob = new Blob([code], { type: 'application/javascript' })
      this.workerUrl = URL.createObjectURL(blob)
      this.worker = new Worker(this.workerUrl)
      this.worker.onmessage = (event) => {
        if (event.data?.type === 'tick') {
          void this.executeTick()
        }
      }
      this.worker.onerror = () => {
        this.terminateWorker()
      }
    } catch {
      this.terminateWorker()
    }
  }

  private terminateWorker(): void {
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'cancel' })
        this.worker.terminate()
      } catch {
        // ignore
      }
      this.worker = null
    }
    if (this.workerUrl) {
      try {
        URL.revokeObjectURL(this.workerUrl)
      } catch {
        // ignore
      }
      this.workerUrl = null
    }
  }

  private clearTimers(): void {
    if (this.timeoutId !== null) {
      window.clearTimeout(this.timeoutId)
      this.timeoutId = null
    }
    if (this.watchdogId !== null) {
      window.clearTimeout(this.watchdogId)
      this.watchdogId = null
    }
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'cancel' })
      } catch {
        // ignore
      }
    }
  }

  private scheduleAfter(delayMs: number): void {
    this.clearTimers()
    if (!this.running || this.disposed) return
    const safeDelay = Math.max(0, Math.floor(delayMs))
    this.nextDueAtMs = Date.now() + safeDelay
    this.onStatusChange?.(this.capturedCount, safeDelay)
    if (this.worker) {
      this.worker.postMessage({ type: 'schedule', delayMs: safeDelay })
    } else {
      this.timeoutId = window.setTimeout(() => {
        this.timeoutId = null
        void this.executeTick()
      }, safeDelay)
    }
  }

  private async executeTick(): Promise<void> {
    if (!this.running || this.disposed) return
    if (this.inFlight) return

    this.inFlight = true
    this.watchdogId = window.setTimeout(() => {
      if (!this.running || this.disposed || !this.inFlight) return
      this.inFlight = false
      this.watchdogId = null
      this.scheduleNext(false)
    }, this.inFlightTimeoutMs)

    let success = false
    try {
      success = await this.onCapture()
    } catch {
      success = false
    } finally {
      if (this.watchdogId !== null) {
        window.clearTimeout(this.watchdogId)
        this.watchdogId = null
      }
      if (this.inFlight) {
        this.inFlight = false
        if (this.running && !this.disposed) {
          this.scheduleNext(success)
        }
      }
    }
  }

  private scheduleNext(success: boolean): void {
    if (success) {
      this.capturedCount += 1
      this.consecutiveRetries = 0
      this.scheduleAfter(this.pickNextIntervalMs(false))
      return
    }
    if (this.consecutiveRetries < this.maxConsecutiveRetries) {
      this.consecutiveRetries += 1
      this.scheduleAfter(this.retryDelayMs)
    } else {
      this.consecutiveRetries = 0
      this.scheduleAfter(this.pickNextIntervalMs(false))
    }
  }
}
