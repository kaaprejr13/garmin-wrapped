import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Counts from 0 to the target once, easing out. Jumps straight there when motion is reduced. */
export function useCountUp(target: number, delay = 0, ms = 1200): number {
  const [value, setValue] = useState(() => (calm() ? target : 0))
  useEffect(() => {
    if (calm()) return setValue(target)
    let frame = 0
    const from = performance.now() + delay
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - from) / ms))
      setValue(target * (1 - (1 - t) ** 4))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    // A page in the background gets no frames: make sure the real number is there anyway.
    const safety = setTimeout(() => setValue(target), delay + ms + 100)
    return () => { cancelAnimationFrame(frame); clearTimeout(safety) }
  }, [target, delay, ms])
  return value
}

export function useSize<T extends Element>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    if (!ref.current) return
    const watch = new ResizeObserver(([e]) => setSize({ w: Math.floor(e.contentRect.width), h: Math.floor(e.contentRect.height) }))
    watch.observe(ref.current)
    return () => watch.disconnect()
  }, [])
  return { ref, ...size }
}

/** One "active" data point, set by the pointer or, with the chart focused, by the arrow keys. */
export function useActive(count: number) {
  const [active, setActive] = useState<number | null>(null)
  const keys = {
    tabIndex: 0,
    onBlur: () => setActive(null),
    onKeyDown: (e: KeyboardEvent) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (!step || !count) return
      e.preventDefault()
      e.stopPropagation()
      setActive(a => (a === null ? (step > 0 ? 0 : count - 1) : Math.min(count - 1, Math.max(0, a + step))))
    },
  }
  return { active, setActive, keys }
}
