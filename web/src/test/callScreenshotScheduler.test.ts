import { describe, it, expect, vi, afterEach } from 'vitest'
import { CallScreenshotScheduler } from '../utils/callScreenshotScheduler'

describe('CallScreenshotScheduler', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('picks first delay in 10..20s and irregular subsequent delays in 45..120s', () => {
    let seed = 17
    const rand = () => {
      seed = (seed * 16807) % 2147483647
      return (seed - 1) / 2147483646
    }

    const scheduler = new CallScreenshotScheduler({
      onCapture: async () => true,
      rand,
    })

    const first = scheduler.pickNextIntervalMs(true)
    expect(first).toBeGreaterThanOrEqual(10_000)
    expect(first).toBeLessThanOrEqual(20_000)

    const intervals: number[] = []
    for (let i = 0; i < 20; i++) {
      intervals.push(scheduler.pickNextIntervalMs(false))
    }

    for (const ms of intervals) {
      expect(ms).toBeGreaterThanOrEqual(45_000)
      expect(ms).toBeLessThanOrEqual(120_000)
    }
    expect(new Set(intervals).size).toBeGreaterThanOrEqual(10)
    for (let i = 1; i < intervals.length; i++) {
      expect(Math.abs(intervals[i] - intervals[i - 1])).toBeGreaterThanOrEqual(10_000)
    }
  })

  it('keeps running after transient failures and stalled attempts', async () => {
    vi.useFakeTimers()
    let calls = 0
    const scheduler = new CallScreenshotScheduler({
      firstDelayMinMs: 1_000,
      firstDelayMaxMs: 1_000,
      intervalMinMs: 50_000,
      intervalMaxMs: 50_000,
      retryDelayMs: 5_000,
      inFlightTimeoutMs: 10_000,
      onCapture: async () => {
        calls++
        if (calls === 1) return false
        if (calls === 2) throw new Error('network error')
        if (calls === 3) {
          return await new Promise<boolean>(() => {
            // simulate hung capture
          })
        }
        return true
      },
    })

    scheduler.start()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(calls).toBe(1)

    await vi.advanceTimersByTimeAsync(5_000)
    expect(calls).toBe(2)

    await vi.advanceTimersByTimeAsync(5_000)
    expect(calls).toBe(3)

    // Watchdog fires after 10s, then retries after 5s
    await vi.advanceTimersByTimeAsync(10_000)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(calls).toBe(4)
    expect(scheduler.getCapturedCount()).toBe(1)

    scheduler.dispose()
  })
})
