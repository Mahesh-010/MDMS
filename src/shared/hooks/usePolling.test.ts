import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPollingController } from './usePolling'

describe('createPollingController', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('runs every intervalMs and stops when stopped', async () => {
    const fn = vi.fn().mockResolvedValue(undefined)
    const controller = createPollingController(fn, {
      intervalMs: 10_000,
      getVisibilityState: () => 'visible',
      subscribeVisibility: () => () => {},
    })

    controller.start()
    expect(fn).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(10_000)
    expect(fn).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(20_000)
    expect(fn).toHaveBeenCalledTimes(3)

    controller.stop()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(fn).toHaveBeenCalledTimes(3)
  })

  it('pauses when the tab is hidden and resumes when visible again', async () => {
    let visibility: DocumentVisibilityState = 'visible'
    const listeners: Array<() => void> = []
    const unsubscribe = vi.fn()
    const fn = vi.fn().mockResolvedValue(undefined)

    const controller = createPollingController(fn, {
      intervalMs: 10_000,
      getVisibilityState: () => visibility,
      subscribeVisibility: (listener) => {
        listeners.push(listener)
        return unsubscribe
      },
    })

    controller.start()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fn).toHaveBeenCalledTimes(1)

    visibility = 'hidden'
    listeners.forEach((listener) => listener())
    await vi.advanceTimersByTimeAsync(30_000)
    expect(fn).toHaveBeenCalledTimes(1)

    visibility = 'visible'
    listeners.forEach((listener) => listener())
    await vi.advanceTimersByTimeAsync(0)
    expect(fn).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(10_000)
    expect(fn).toHaveBeenCalledTimes(3)

    controller.stop()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('avoids overlapping requests when a previous poll is still in flight', async () => {
    let resolveFirst: () => void = () => {}
    const fn = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveFirst = resolve
        }),
    )

    const controller = createPollingController(fn, {
      intervalMs: 10_000,
      getVisibilityState: () => 'visible',
      subscribeVisibility: () => () => {},
    })

    controller.start()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fn).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(20_000)
    expect(fn).toHaveBeenCalledTimes(1)

    resolveFirst()
    await vi.advanceTimersByTimeAsync(0)

    await vi.advanceTimersByTimeAsync(10_000)
    expect(fn).toHaveBeenCalledTimes(2)

    controller.stop()
  })
})
