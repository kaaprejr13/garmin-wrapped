import { useEffect, useRef, useState } from 'react'
import { MONTHS, api, clock, colorOf, day, hm, km, measure, n0, n1, type TrackPoint, type Year } from './api'
import { paintBody } from './Figure'
import { paintScene } from './scene'
import { tr, trUnit } from './i18n'
import { titleOf } from './screens'
import { busiest } from './TileMap'

const W = 1080, H = 1920, M = 72, FONT = '"Geist Variable", system-ui, sans-serif', MONO = '"Geist Mono Variable", monospace'
type Stat = [value: string, unit: string, label: string]
type Visual =
  | { kind: 'blocks'; title: string; values: number[]; labels: string[]; color: string }
  | { kind: 'donut'; title: string; parts: { name: string; value: number; color: string; text: string }[] }
  | { kind: 'rows'; title: string; rows: [string, string, string][] }
  | { kind: 'bars'; title: string; rows: [string, number, string, string][] }
  | { kind: 'route'; title: string; id: number; color: string }
  | { kind: 'routes'; title: string }
  | { kind: 'body'; title: string; sets: Record<string, number> }
export type Poster = { screen: string; stats: Stat[]; visual: Visual }

/** What goes on the picture of each story card. Body numbers appear only on the body card itself. */
export function posterOf(y: Year, screen: string): Poster {
  const t = y.totals, r = y.records
  const time: Stat = [n0((t.duration_s ?? 0) / 3600), 'h', 'in motion'], count: Stat = [n0(t.count), '', 'activities'], days: Stat = [n0(t.active_days), '', 'active days']
  const far: Stat[] = t.distance_m ? [[km(t.distance_m), 'km', 'distance']] : [], up: Stat[] = t.gain_m ? [[n0(t.gain_m), 'm', 'climbing']] : []
  const months: Visual = { kind: 'blocks', title: 'Hours by month', values: y.months.map(m => m.duration_s ?? 0), labels: MONTHS, color: '#4d86ff' }
  const split: Visual = { kind: 'donut', title: 'Time by sport', parts: [...y.chapters, ...y.also_did].slice(0, 7).map(c => ({ name: c.title, value: c.duration_s ?? 0, color: colorOf(c.id), text: hm(c.duration_s ?? 0) })) }
  if (screen.startsWith('sport-')) {
    const g = screen.slice(6), s = y.sports[g], [v, u] = measure(s.metric, s.metric_total ?? 0)
    const stats: Stat[] = [[v, u, s.metric === 'loss_m' ? 'downhill' : 'in total'], [n0(s.count), '', 'sessions']]
    const five = g === 'running' && s.fastest.find(f => f.metres === 5000)
    if (five) stats.push([clock(five.seconds), '', 'fastest 5 km'])
    else if (s.gain_m) stats.push([n0(s.gain_m), 'm', 'climbing'])
    else if (s.top_speed_kmh && g === 'skiing') stats.push([n0(s.top_speed_kmh), 'km/h', 'top speed'])
    else if (s.average_s) stats.push([hm(s.average_s), '', 'on average'])
    const star = s.highlight && y.activities.find(a => a.id === s.highlight!.id)
    const visual: Visual = star?.has_track
      ? { kind: 'route', title: `${star.name || titleOf(y, g)}, ${star.distance_m ? `${km(star.distance_m)} km, ` : ''}${day(star.date)}`, id: star.id, color: colorOf(g) }
      : { kind: 'blocks', title: `${titleOf(y, g)} by month`, values: s.months, labels: MONTHS, color: colorOf(g) }
    return { screen, stats, visual }
  }
  switch (screen) {
    case 'also': return { screen, stats: [[n0(y.also_did.length), '', 'other sports']], visual: { kind: 'rows', title: 'Also did', rows: y.also_did.slice(0, 8).map(c => [c.title, `${c.count} ×`, colorOf(c.id)]) } }
    case 'records': {
      const rows: [string, string, string][] = []
      if (r.longest_ride?.distance_m) rows.push(['Longest ride', `${km(r.longest_ride.distance_m)} km`, colorOf('cycling')])
      if (r.longest_run?.distance_m) rows.push(['Longest run', `${km(r.longest_run.distance_m)} km`, colorOf('running')])
      const five = r.fastest_runs.find(f => f.metres === 5000)
      if (five) rows.push(['Fastest 5 km', clock(five.seconds), colorOf('running')])
      if (r.most_climbing?.gain_m) rows.push(['Most climbing', `${n0(r.most_climbing.gain_m)} m`, colorOf(r.most_climbing.group)])
      if (r.longest_day) rows.push(['Longest day', hm(r.longest_day.value), '#fff'])
      if (r.biggest_week) rows.push(['Biggest week', hm(r.biggest_week.value), '#fff'])
      if (r.biggest_month) rows.push([`Biggest month, ${MONTHS[r.biggest_month.month - 1]}`, hm(r.biggest_month.value), '#fff'])
      return { screen, stats: r.longest_streak ? [[n0(r.longest_streak.days), '', 'days in a row'], days] : [days], visual: { kind: 'rows', title: 'Records of the year', rows } }
    }
    case 'routes': return { screen, stats: [[n0(y.routes), '', 'routes'], ...far], visual: { kind: 'routes', title: 'Everywhere you went' } }
    case 'body': {
      const m = y.body!.metrics, show = (id: string, v: number) => (id === 'sleep' ? hm(v * 3600) : id === 'weight' ? n1(v) : n0(v))
      return { screen, stats: m.slice(0, 3).map(x => [show(x.id, x.mean), x.id === 'sleep' ? '' : x.unit, x.label.toLowerCase()]), visual: { kind: 'blocks', title: `${m[0].label}, week by week`, values: m[0].weeks.map(w => w.mean), labels: m[0].weeks.map(w => day(w.monday)), color: '#9be22b' } }
    }
    case 'muscles': return { screen, stats: [[n0(y.muscles!.sets), '', 'hard sets'], [n0(y.muscles!.sessions), '', y.muscles!.sessions === 1 ? 'gym session' : 'gym sessions']], visual: { kind: 'body', title: 'Hard sets per muscle', sets: y.muscles!.by_muscle } }
    case 'months': return { screen, stats: [days, time], visual: months }
    case 'persona': return { screen, stats: [count, days], visual: { kind: 'bars', title: 'How close to each type', rows: y.persona!.rules.map(p => [p.name.replace(/^the /, ''), p.score / Math.max(1.6, y.persona!.rules[0].score), p.id === 'goat' ? `${n0(p.value)} m/h` : `${Math.round(p.value * 100)}%`, p.id === y.persona!.id ? '#8fa2ff' : 'rgba(255,255,255,.6)']) } }
    case 'totals': return { screen, stats: [time, ...far, ...up], visual: split }
    case 'closing': return { screen, stats: [count, ...far, ...up], visual: split }
    default: return { screen, stats: [count, days, time], visual: months }
  }
}

function wrap(ctx: CanvasRenderingContext2D, words: [string, string][], width: number) {
  const lines: [string, string][][] = [[]]
  let used = 0
  for (const [word, color] of words) {
    const w = ctx.measureText(`${word} `).width
    if (used + w > width && lines.at(-1)!.length) { lines.push([]); used = 0 }
    lines.at(-1)!.push([word, color]); used += w
  }
  return lines
}

const load = (src: string) => new Promise<HTMLImageElement | null>(done => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = src })

export async function drawPoster(y: Year, p: Poster, hideEnds: boolean): Promise<HTMLCanvasElement> {
  await Promise.all([document.fonts.load(`600 80px ${FONT}`), document.fonts.load(`300 80px ${FONT}`), document.fonts.load(`500 26px ${MONO}`)])
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')!
  const photo = y.photos[p.screen], img = photo && await load(`/api/photos/${photo.id}`)
  if (img) {
    const k = Math.max(W / img.width, H / img.height)
    ctx.filter = `brightness(${1 - 0.4 * photo.brightness})`
    ctx.drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k)
    ctx.filter = 'none'
  } else paintScene(ctx, W, H, p.screen)
  const back = document.createElement('canvas')
  back.width = W; back.height = H
  const bc = back.getContext('2d')!
  bc.filter = 'blur(38px)'
  bc.drawImage(c, -40, -40, W + 80, H + 80)
  const shade = ctx.createLinearGradient(0, 0, 0, 760)
  shade.addColorStop(0, 'rgba(10,14,28,.55)'); shade.addColorStop(1, 'rgba(10,14,28,0)')
  ctx.fillStyle = shade; ctx.fillRect(0, 0, W, 760)

  const glass = (x: number, top: number, w: number, h: number) => {
    ctx.save()
    ctx.beginPath(); ctx.roundRect(x, top, w, h, 44); ctx.clip()
    ctx.drawImage(back, 0, 0); ctx.fillStyle = 'rgba(44,48,58,.5)'; ctx.fillRect(x, top, w, h)
    ctx.restore()
    ctx.strokeStyle = 'rgba(255,255,255,.26)'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.roundRect(x, top, w, h, 44); ctx.stroke()
  }
  const say = (s: string, x: number, top: number, font: string, color = '#fff', align: CanvasTextAlign = 'left') => { ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(s, x, top) }

  say(`Garmin Wrapped ${y.year}`, M, 142, `500 34px ${FONT}`, 'rgba(255,255,255,.86)')
  const line = y.headlines[p.screen]
  let top = 250
  if (line) {
    ctx.textAlign = 'left'
    let size = 88
    const words = [...line.white.split(' ').map(w => [w, '#fff'] as [string, string]), ...line.accent.split(' ').map(w => [w, '#a3b3ff'] as [string, string])]
    let lines: [string, string][][]
    do { ctx.font = `500 ${size}px ${FONT}`; ctx.letterSpacing = `${-size * 0.025}px`; lines = wrap(ctx, words, W - 2 * M); size -= 4 } while (lines.length > 5 && size > 56)
    for (const l of lines) {
      let x = M
      for (const [word, color] of l) { ctx.fillStyle = color; ctx.fillText(word, x, top); x += ctx.measureText(`${word} `).width }
      top += size * 1.18
    }
    ctx.letterSpacing = '0px'
  }
  const statsTop = H - 480, boxTop = top - 10, boxH = statsTop - 28 - boxTop
  glass(M - 16, boxTop, W - 2 * M + 32, boxH)
  glass(M - 16, statsTop, W - 2 * M + 32, 270)

  const [x0, y0, iw, ih] = [M + 34, boxTop + 130, W - 2 * M - 68, boxH - 180]
  ctx.save()
  ctx.beginPath(); ctx.rect(M, boxTop, W - 2 * M, 100); ctx.clip()
  say(tr(p.visual.title), x0, boxTop + 72, `600 34px ${FONT}`)
  ctx.restore()
  const v = p.visual
  if (v.kind === 'blocks') {
    const max = Math.max(...v.values, 1e-9), gap = v.values.length > 20 ? 4 : 12, slot = (iw + gap) / v.values.length
    v.values.forEach((n, i) => {
      const h = n > 0 ? Math.max(6, (n / max) * (ih - 50)) : 0
      ctx.beginPath(); ctx.roundRect(x0 + i * slot, y0 + ih - 46 - h, slot - gap, h, Math.min(8, slot / 5))
      ctx.globalAlpha = n === max ? 1 : 0.75; ctx.fillStyle = v.color; ctx.fill(); ctx.globalAlpha = 1
    })
    const marks = v.values.length === 12 ? [0, 3, 6, 9] : [0, Math.floor(v.values.length / 2)]
    marks.forEach(i => say(v.labels[i], x0 + i * slot, y0 + ih, `500 26px ${MONO}`, 'rgba(255,255,255,.8)'))
    say(v.labels.at(-1)!, x0 + iw, y0 + ih, `500 26px ${MONO}`, 'rgba(255,255,255,.8)', 'right')
  } else if (v.kind === 'donut') {
    const sum = v.parts.reduce((s, q) => s + q.value, 0) || 1, listH = v.parts.length * 58
    const rad = Math.max(90, Math.min(210, (ih - listH - 40) / 2 - 26)), cx = W / 2, cy = y0 + rad + 26
    let a = -Math.PI / 2
    for (const q of v.parts) { const d = (q.value / sum) * Math.PI * 2; ctx.beginPath(); ctx.arc(cx, cy, rad, a, a + Math.max(0.01, d - 0.03)); ctx.strokeStyle = q.color; ctx.lineWidth = 46; ctx.stroke(); a += d }
    v.parts.forEach((q, i) => { const ty = y0 + ih - listH + i * 58 + 40; ctx.beginPath(); ctx.arc(x0 + 8, ty - 10, 8, 0, 7); ctx.fillStyle = q.color; ctx.fill(); say(tr(q.name), x0 + 34, ty, `500 32px ${FONT}`); say(q.text, x0 + iw, ty, `500 28px ${MONO}`, 'rgba(255,255,255,.9)', 'right') })
  } else if (v.kind === 'rows' || v.kind === 'bars') {
    const step = Math.min(118, ih / v.rows.length)
    v.rows.forEach((row, i) => {
      const ty = y0 + i * step + step * 0.55
      if (v.kind === 'rows') {
        const [name, value, color] = row as [string, string, string]
        ctx.beginPath(); ctx.arc(x0 + 8, ty - 11, 8, 0, 7); ctx.fillStyle = color; ctx.fill()
        say(tr(name), x0 + 36, ty, `500 36px ${FONT}`); say(value, x0 + iw, ty, `500 34px ${MONO}`, '#fff', 'right')
        ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.fillRect(x0, y0 + (i + 1) * step - 2, iw, 2)
      } else {
        const [name, part, value, color] = row as [string, number, string, string]
        say(tr(name), x0, ty - 12, `500 32px ${FONT}`); say(value, x0 + iw, ty - 12, `500 28px ${MONO}`, 'rgba(255,255,255,.9)', 'right')
        ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.roundRect(x0, ty + 10, iw, 12, 6); ctx.fill()
        ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x0, ty + 10, Math.max(12, iw * Math.min(1, part)), 12, 6); ctx.fill()
      }
    })
  } else if (v.kind === 'body') {
    const scale = Math.min(ih / 456, iw / 420)
    paintBody(ctx, W / 2 - 205 * scale, y0 - 10, scale, v.sets, false); paintBody(ctx, W / 2 + 5 * scale, y0 - 10, scale, v.sets, true)
  } else {
    let lines: { color: string; pts: [number, number][] }[] = []
    if (v.kind === 'route') {
      const { track } = await api.activity(v.id, y.sample, hideEnds)
      lines = track ? [{ color: v.color, pts: (track as TrackPoint[]).map(q => [q[1], q[0]]) }] : []
    } else lines = busiest(await api.routes(y.sample, hideEnds)).map(q => ({ color: colorOf(q.group), pts: q.points.map(([la, lo]) => [lo, la]) }))
    const flat = lines.flatMap(l => l.pts)
    if (flat.length) {
      const xs = flat.map(q => q[0]), ys = flat.map(q => q[1])
      const [ax, bx, ay, by] = [xs.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b)), ys.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.max(a, b))]
      const sq = Math.cos((((ay + by) / 2) * Math.PI) / 180), k = Math.min(iw / ((bx - ax) * sq || 1e-9), ih / (by - ay || 1e-9))
      const ox = x0 + (iw - (bx - ax) * sq * k) / 2, oy = y0 + (ih - (by - ay) * k) / 2
      ctx.lineJoin = ctx.lineCap = 'round'
      for (const l of lines) {
        ctx.beginPath()
        l.pts.forEach(([lo, la], i) => { const q: [number, number] = [ox + (lo - ax) * sq * k, oy + (by - la) * k]; if (i) ctx.lineTo(...q); else ctx.moveTo(...q) })
        ctx.strokeStyle = l.color
        ctx.globalAlpha = 0.2; ctx.lineWidth = v.kind === 'route' ? 26 : 9; ctx.stroke()
        ctx.globalAlpha = 1; ctx.lineWidth = v.kind === 'route' ? 7 : 2.6; ctx.stroke()
      }
    } else say(tr('No route to show'), W / 2, y0 + ih / 2, `500 34px ${FONT}`, 'rgba(255,255,255,.8)', 'center')
  }

  const stats = p.stats.slice(0, 3), cell = iw / stats.length
  let size = 96 // one size for the whole row, so no number looks more important than the next
  const fits = () => { ctx.font = `300 ${size}px ${FONT}`; return stats.every(([v2, u]) => ctx.measureText(v2).width + (u ? u.length * 17 + 10 : 0) <= cell - 22) }
  while (!fits() && size > 40) size -= 3
  stats.forEach(([value, unit, label], i) => {
    const x = x0 + i * cell
    ctx.letterSpacing = `${-size * 0.035}px`
    say(value, x, statsTop + 150, `300 ${size}px ${FONT}`)
    const w = ctx.measureText(value).width
    ctx.letterSpacing = '0px'
    if (unit) say(tr(unit), x + w + 10, statsTop + 150, `500 30px ${FONT}`, 'rgba(255,255,255,.85)')
    const n = Number(value.replace(/[.,](?=\d{3})/g, ''))
    say(Number.isInteger(n) && !unit ? trUnit(label, n)! : tr(label), x, statsTop + 208, `500 30px ${FONT}`, 'rgba(255,255,255,.8)')
  })
  say(tr(y.sample ? 'Sample data, not a real year' : `${day(y.since)} to ${day(y.as_of)} ${y.year}`), M, H - 96, `500 28px ${FONT}`, 'rgba(255,255,255,.82)')
  return c
}

export function ShareDialog({ y, screen, onClose }: { y: Year; screen: string; onClose: () => void }) {
  const poster = posterOf(y, screen)
  const mapped = poster.visual.kind === 'route' || poster.visual.kind === 'routes'
  const [hide, setHide] = useState(true)
  const [url, setUrl] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.focus() }, [])
  useEffect(() => {
    let live = true, made: string | null = null
    setUrl(null)
    drawPoster(y, posterOf(y, screen), hide)
      .then(c => new Promise<Blob | null>(ok => c.toBlob(ok, 'image/png')))
      .then(b => { if (!b) throw new Error('The picture could not be made.'); if (live) { made = URL.createObjectURL(b); setUrl(made) } })
      .catch(e => { if (live) setProblem((e as Error).message) })
    return () => { live = false; if (made) URL.revokeObjectURL(made) }
  }, [y, screen, hide])
  return (
    <div className="veil" onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) onClose() }}>
      <div className="card share" role="dialog" aria-label={tr('Share this card')} tabIndex={-1} ref={box}>
        <header><h2>{tr('Share this card')}</h2><button className="quiet" onClick={onClose}>{tr('Close')}</button></header>
        <div className="share-body">
          <div className="phone">{url ? <img src={url} alt={tr('Preview of the picture')} /> : <p>{tr(problem ?? 'Drawing…')}</p>}</div>
          <div className="share-side">
            <p>{tr('A 1080 × 1920 picture, made on this computer. Nothing is uploaded.')}</p>
            {screen === 'body' && <p>{tr('This card holds your body data. It is only exported because you chose it.')}</p>}
            {mapped && <label className="check"><input type="checkbox" checked={hide} onChange={e => setHide(e.target.checked)} />{tr('Hide the first and last 500 m of every route')}</label>}
            {mapped && !hide && <p className="problem">{tr('The picture now shows where you start and finish, which may be your home.')}</p>}
            {url && <a className="button main" href={url} download={`garmin-wrapped-${y.year}-${screen.replace('sport-', '')}${y.sample ? '-sample' : ''}.png`}>{tr('Save picture')}</a>}
          </div>
        </div>
      </div>
    </div>
  )
}
