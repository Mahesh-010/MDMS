import { useEffect, useRef } from 'react'

export interface UsePollingOptions {
  enabled?: boolean
  runOnVisible?: boolean
}

export interface PollingControllerOptions {
  intervalMs: number
  runOnVisible?: boolean
  getVisibilityState?: () => DocumentVisibilityState
  subscribeVisibility?: (listener: () => void) => () => void
  setIntervalFn?: (callback: () => void, ms: number) => ReturnType<typeof setInterval>
  clearIntervalFn?: (id: ReturnType<typeof setInterval>) => void
}

/**
 * Creates a visibility-aware, non-overlapping polling controller.
 */
export function createPollingController(
  fn: () => Promise<void> | void,
  options: PollingControllerOptions,
) {
  const {
    intervalMs,
    runOnVisible = true,
    getVisibilityState = () =>
      typeof document !== 'undefined' ? document.visibilityState : 'visible',
    subscribeVisibility = (listener) => {
      if (typeof document === 'undefined') return () => {}
      document.addEventListener('visibilitychange', listener)
      return () => document.removeEventListener('visibilitychange', listener)
    },
    setIntervalFn = (callback, ms) => globalThis.setInterval(callback, ms),
    clearIntervalFn = (id) => globalThis.clearInterval(id),
  } = options

  let disposed = false
  let inFlight = false
  let timerId: ReturnType<typeof setInterval> | null = null
  let unsubscribeVisibility: (() => void) | null = null

  const runTick = () => {
    if (disposed || inFlight) return
    if (getVisibilityState() === 'hidden') return

    inFlight = true
    Promise.resolve()
      .then(() => fn())
      .catch(() => {
        // Callers handle their own error state; polling continues on next tick.
      })
      .finally(() => {
        inFlight = false
      })
  }

  const startTimer = () => {
    if (disposed || timerId !== null || intervalMs <= 0) return
    timerId = setIntervalFn(runTick, intervalMs)
  }

  const stopTimer = () => {
    if (timerId === null) return
    clearIntervalFn(timerId)
    timerId = null
  }

  const handleVisibilityChange = () => {
    if (getVisibilityState() === 'hidden') {
      stopTimer()
      return
    }
    if (runOnVisible) runTick()
    startTimer()
  }

  const start = () => {
    if (disposed || intervalMs <= 0) return
    unsubscribeVisibility = subscribeVisibility(handleVisibilityChange)
    if (getVisibilityState() !== 'hidden') {
      startTimer()
    }
  }

  const stop = () => {
    disposed = true
    stopTimer()
    unsubscribeVisibility?.()
    unsubscribeVisibility = null
  }

  return { start, stop }
}

/**
 * Polls `fn` every `intervalMs` (default 10s), pausing when the tab is hidden,
 * stopping on unmount, and skipping ticks while a previous request is in flight.
 */
export function usePolling(
  fn: () => Promise<void> | void,
  intervalMs = 10_000,
  options: UsePollingOptions = {},
): void {
  const { enabled = true, runOnVisible = true } = options
  const fnRef = useRef(fn)

  useEffect(() => {
    fnRef.current = fn
  }, [fn])

  useEffect(() => {
    if (!enabled || intervalMs <= 0) return

    const controller = createPollingController(() => fnRef.current(), {
      intervalMs,
      runOnVisible,
    })
    controller.start()

    return () => {
      controller.stop()
    }
  }, [enabled, intervalMs, runOnVisible])
}
