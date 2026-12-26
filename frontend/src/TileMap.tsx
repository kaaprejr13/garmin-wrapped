import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { useSize } from './hooks'
import { tr } from './i18n'

export type MapRoute = { id: number; color: string; points: [number, number][] }
export type View = { x: number; y: number; zoom: number } // centre in the 0..1 world square

export const mx = (lon: number) => (lon + 180) / 360
export const my = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180)
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)
}
const MAX_TILE_ZOOM = 17

export function fit(routes: { xy: [number, number][] }[], w: number, h: number, pad: number): View {
  let [x0, y0, x1, y1] = [1, 1, 0, 0]
  for (const r of routes) for (const [x, y] of r.xy) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const span = Math.max((x1 - x0) / Math.max(40, w - pad * 2), (y1 - y0) / Math.max(40, h - pad * 2), 1e-9)
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, zoom: Math.min(16.5, Math.log2(1 / span / 256)) }
}

/** The area with the most routes. One trip abroad would otherwise shrink home to a dot. */
export function busiest<T extends { points: [number, number][] }>(routes: T[]): T[] {
  let best: T[] = []
  for (const r of routes) {
    const near = routes.filter(q => Math.hypot(r.points[0][0] - q.points[0][0], (r.points[0][1] - q.points[0][1]) * 0.7) < 1.3)
    if (near.length > best.length) best = near
  }
  return best
}

/** The map tiles that cover a view, and where they go */
export function tilesFor(view: View, w: number, h: number) {
  const z = Math.max(0, Math.min(MAX_TILE_ZOOM, Math.round(view.zoom)))
  const size = 256 * 2 ** (view.zoom - z), n = 2 ** z
  const [left, top] = [view.x * n - w / 2 / size, view.y * n - h / 2 / size]
  const tiles: [number, number][] = []
  for (let y = Math.floor(top); y <= top + h / size; y++) for (let x = Math.floor(left); x <= left + w / size; x++) if (x >= 0 && y >= 0 && x < n && y < n) tiles.push([x, y])
  return { z, size, left, top, tiles }
}

/** Routes over a quiet map. Without internet the tiles stay away and the routes are drawn on plain glass. */
export function TileMap({ routes, shown, onPick, move = false, single = false, marks = [], legend }: {
  routes: MapRoute[]
  /** How many routes to draw, fractions draw part of the next one. All of them when left out. */
  shown?: number
  onPick?: (id: number) => void
  move?: boolean
  /** One route only: fill it, mark start and finish */
  single?: boolean
  marks?: { at: [number, number]; label: string }[]
  legend?: string
}) {
  const { ref, w, h } = useSize<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const world = useMemo(() => routes.map(r => ({ ...r, xy: r.points.map(([la, lo]) => [mx(lo), my(la)] as [number, number]) })), [routes])
  const all = useMemo(() => (w && h && world.length ? fit(world, w, h, single ? 34 : 26) : null), [world, w, h, single])
  const home = useMemo(() => {
    if (!all || single) return all
    const near = new Set(busiest(routes).map(r => r.id))
    return fit(world.filter(r => near.has(r.id)), w, h, 26)
  }, [all, routes, world, w, h, single])
  const [moved, setMoved] = useState<View | null>(null)
  const view = moved ?? home
  useEffect(() => setMoved(null), [home])
  const drag = useRef<{ x: number; y: number; view: View; far: boolean } | null>(null)

  const place = useCallback((x: number, y: number, v: View) => {
    const s = 256 * 2 ** v.zoom
    return [(x - v.x) * s + w / 2, (y - v.y) * s + h / 2]
  }, [w, h])

  useEffect(() => {
    const c = canvas.current, ctx = c?.getContext('2d')
    if (!c || !ctx || !view || !w || !h) return
    const dpr = window.devicePixelRatio || 1
    c.width = w * dpr; c.height = h * dpr
    ctx.scale(dpr, dpr)
    ctx.lineJoin = ctx.lineCap = 'round'
    const upTo = shown ?? world.length
    world.forEach((r, i) => {
      if (i >= upTo || r.xy.length < 2) return
      const part = Math.min(1, upTo - i)
      const n = Math.max(2, Math.ceil(r.xy.length * part))
      const newest = shown !== undefined && upTo < world.length && i >= upTo - 1.0001
      ctx.beginPath()
      for (let k = 0; k < n; k++) { const [x, y] = place(r.xy[k][0], r.xy[k][1], view); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y) }
      if (single) {
        const [a, b] = [place(...r.xy[0], view), place(...r.xy.at(-1)!, view)]
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < Math.min(w, h) * 0.2) { ctx.globalAlpha = 0.2; ctx.fillStyle = r.color; ctx.fill() }
      }
      ctx.strokeStyle = newest ? '#fff' : r.color
      ctx.globalAlpha = 0.2; ctx.lineWidth = single ? 8 : 5; ctx.stroke()
      ctx.globalAlpha = newest || single ? 1 : 0.85; ctx.lineWidth = single ? 2.4 : newest ? 2.2 : 1.5; ctx.stroke()
      ctx.globalAlpha = 1
    })
  }, [world, view, w, h, shown, single, place])

  const zoomBy = useCallback((by: number, px = w / 2, py = h / 2) => {
    setMoved(m => {
      const v = m ?? home
      if (!v) return m
      const zoom = Math.min(17, Math.max(2, v.zoom + by))
      const [a, b] = [256 * 2 ** v.zoom, 256 * 2 ** zoom]
      return { zoom, x: v.x + (px - w / 2) * (1 / a - 1 / b), y: v.y + (py - h / 2) * (1 / a - 1 / b) }
    })
  }, [home, w, h])
  useEffect(() => {
    const el = ref.current
    if (!el || !move) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const b = el.getBoundingClientRect()
      zoomBy(-e.deltaY / 300, e.clientX - b.left, e.clientY - b.top)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [move, zoomBy, ref])

  if (!view) return <div className="map" ref={ref} />
  const { z, size, left, top, tiles } = tilesFor(view, w, h)

  const metresPerPx = (40_075_016 * Math.cos(Math.atan(Math.sinh(Math.PI * (1 - 2 * view.y))))) / (256 * 2 ** view.zoom)
  const scale = [50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000, 200_000, 500_000].find(m => m / metresPerPx > 46) ?? 1_000_000
  const down = (e: PointerEvent) => { if (move || onPick) drag.current = { x: e.clientX, y: e.clientY, view, far: false } }
  const drift = (e: PointerEvent) => {
    const d = drag.current
    if (!d || !move) return
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y]
    if (!d.far && Math.hypot(dx, dy) < 4) return
    if (!d.far) { d.far = true; e.currentTarget.setPointerCapture(e.pointerId) }
    const s = 256 * 2 ** d.view.zoom
    setMoved({ ...d.view, x: d.view.x - dx / s, y: d.view.y - dy / s })
  }
  const up = (e: PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d || d.far || !onPick) return
    const b = e.currentTarget.getBoundingClientRect()
    const [px, py] = [e.clientX - b.left, e.clientY - b.top]
    let best = 12, id: number | null = null
    world.slice(0, shown === undefined ? undefined : Math.ceil(shown)).forEach(r => r.xy.forEach(p => {
      const [x, y] = place(p[0], p[1], view), dist = Math.hypot(x - px, y - py)
      if (dist < best) { best = dist; id = r.id }
    }))
    if (id !== null) onPick(id)
  }

  const one = single ? world[0] : null
  // only the kilometre marks that have room, so a straight ride doesn't become a string of beads
  const roomy: { m: { at: [number, number]; label: string }; x: number; y: number }[] = []
  const taken = one ? [place(...one.xy[0], view), place(...one.xy.at(-1)!, view)] : []
  for (const m of marks) {
    const [x, y] = place(mx(m.at[1]), my(m.at[0]), view)
    if (taken.every(p => Math.hypot(p[0] - x, p[1] - y) > 27)) { roomy.push({ m, x, y }); taken.push([x, y]) }
  }
  return (
    <div className={`map ${move ? 'moves' : ''}`} ref={ref} onPointerDown={down} onPointerMove={drift} onPointerUp={up} onPointerCancel={() => { drag.current = null }}
      onDoubleClick={move ? e => { const b = e.currentTarget.getBoundingClientRect(); zoomBy(1, e.clientX - b.left, e.clientY - b.top) } : undefined}>
      <div className="tiles">
        {tiles.map(([x, y]) => (
          <img key={`${z}/${x}/${y}`} src={`/api/tile/${z}/${x}/${y}`} alt="" draggable={false} onLoad={e => { e.currentTarget.style.opacity = '1' }}
            style={{ left: (x - left) * size, top: (y - top) * size, width: size + 0.5, height: size + 0.5 }} />
        ))}
      </div>
      <canvas ref={canvas} style={{ width: w, height: h }} role="img" aria-label={single ? 'Map of the route' : `Map with ${routes.length} routes`} />
      {one && roomy.map(({ m, x, y }, i) => {
        return <b key={m.label} className="stop" title={`${m.label} km`} style={{ left: x, top: y, borderColor: one.color, animationDelay: `${600 + i * 90}ms` }}>{m.label}</b>
      })}
      {one && [one.xy.at(-1)!, one.xy[0]].map((p, i) => { const [x, y] = place(...p, view); return <b key={`e${i}`} className={`end ${i ? 'start' : ''}`} style={{ left: x, top: y, background: i ? '#fff' : one.color }} /> })}
      {legend && <p className="map-note">{tr(legend)}</p>}
      <p className="map-scale"><i style={{ width: scale / metresPerPx }} />{scale >= 1000 ? `${scale / 1000} km` : `${scale} m`}</p>
      {move && <div className="map-zoom"><button aria-label={tr('Zoom in')} onClick={() => zoomBy(0.8)}>+</button><button aria-label={tr('Zoom out')} onClick={() => zoomBy(-0.8)}>−</button>{moved ? <button aria-label={tr('Back to the start view')} title={tr('Back to the start view')} onClick={() => setMoved(null)}>⤡</button>
        : all && home && all.zoom < home.zoom - 0.3 && <button aria-label={tr('Show all routes')} title={tr('Show all routes')} onClick={() => setMoved(all)}>⤢</button>}</div>}
      <p className="map-credit">{tr('© OpenStreetMap contributors')}</p>
    </div>
  )
}
