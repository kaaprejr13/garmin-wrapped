import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { colorOf, day, hm, km, n0, n1, pace, weekday, type Route, type Year } from './api'
import { tr, trUnit } from './i18n'
import { CalendarHeat, facts, kmMarks, titleOf, useTrack } from './screens'
import { TileMap } from './TileMap'
import { Big, Card, Line, Rows, Slashed, type RowItem } from './ui'

// The video maker is only fetched when somebody wants a video
const VideoDialog = lazy(() => import('./video').then(m => ({ default: m.VideoDialog })))

/** January to December with one slider. All totals come ready-made from the stats module. */
export function Replay({ y, routes, open }: { y: Year; routes: Route[] | null; open: (id: number) => void }) {
  const last = y.replay.count.length - 1
  const first = Math.max(0, Math.round((Date.parse(y.since) - Date.UTC(y.year, 0, 1)) / 86_400_000))
  const [at, setAt] = useState(last)
  const [playing, setPlaying] = useState(false)
  const [filming, setFilming] = useState(false)
  const pos = useRef(last)
  useEffect(() => {
    if (!playing) return
    if (pos.current >= last) pos.current = first
    let frame = 0, before = performance.now()
    const tick = (now: number) => {
      pos.current = Math.min(last, pos.current + ((now - before) / 1000) * 18) // about 20 seconds for a year
      before = now
      setAt(Math.floor(pos.current))
      if (pos.current < last) frame = requestAnimationFrame(tick)
      else setPlaying(false)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, first, last])
  useEffect(() => {
    if (!filming) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setFilming(false) }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [filming])
  const iso = new Date(Date.UTC(y.year, 0, 1 + at)).toISOString().slice(0, 10)
  const lines = useMemo(() => (routes ?? []).map(r => ({ id: r.id, color: colorOf(r.group), points: r.points })), [routes])
  const shown = useMemo(() => (routes ?? []).filter(r => r.date <= iso).length, [routes, iso])
  const today = y.activities.filter(a => a.date === iso)
  const r = y.replay
  return (<>
    {filming && <Suspense fallback={null}><VideoDialog y={y} onClose={() => setFilming(false)} /></Suspense>}
    <div className="grid g-replay">
      <Card title="The year so far" pill={weekday(iso)} area="a" action={routes?.length ? { label: 'Save as video', run: () => { setPlaying(false); setFilming(true) } } : undefined}>
        <p className="big">{day(iso)}</p>
        <p className="sub">{today.length ? <Slashed parts={today.map(a => a.name || titleOf(y, a.group))} /> : tr('A day off')}</p>
        <div className="player">
          <button className="play" aria-label={tr(playing ? 'Pause' : 'Play')} onClick={() => setPlaying(p => !p)}>
            <svg viewBox="0 0 24 24">{playing ? <path d="M8 5v14M16 5v14" /> : <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />}</svg>
          </button>
          <input type="range" min={first} max={last} value={at} aria-label={tr('Day of the year')} aria-valuetext={day(iso)}
            onChange={e => { setPlaying(false); pos.current = +e.target.value; setAt(+e.target.value) }} style={{ '--at': `${((at - first) / Math.max(1, last - first)) * 100}%` } as React.CSSProperties} />
        </div>
      </Card>
      <Card title="Totals" area="b">
        <div className="figures4">
          {([[r.count[at], 'activities'], [r.duration_s[at] / 3600, 'hours'], [r.distance_m[at] / 1000, 'km'], [r.gain_m[at], 'm up']] as [number, string][]).map(([v, u]) => <p className="big" key={u}>{n0(v)}<small>{trUnit(u, Math.round(v))}</small></p>)}
        </div>
      </Card>
      <Card title="Map" pill={`${shown} routes`} area="c" foot="Garmin GPS"><TileMap routes={lines} shown={shown} move onPick={open} /></Card>
      <Card title="Calendar" pill={`${n0(r.active_days[at])} active days`} area="d"><CalendarHeat y={y} until={at} /></Card>
    </div>
  </>)
}

/** One activity: its route, numbers and elevation. */
export function ActivityPanel({ id, y, onClose }: { id: number; y: Year; onClose: () => void }) {
  const a = y.activities.find(x => x.id === id)!
  const track = useTrack(a.has_track ? id : undefined, y.sample)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.focus() }, [])
  const routes = useMemo(() => (track && track.length > 1 ? [{ id, color: colorOf(a.group), points: track.map(p => [p[0], p[1]] as [number, number]) }] : null), [track, id, a])
  const heights = useMemo(() => (track ?? []).filter(p => p[2] !== null), [track])
  const far = track?.at(-1)?.[3] || 1
  const marks = useMemo(() => kmMarks(track), [track])
  const rows: RowItem[] = [
    { title: 'Date', value: `${day(a.date)}, ${a.time}` },
    ...(a.distance_m ? [{ title: a.group === 'skiing' ? 'Distance downhill' : 'Distance', value: `${km(a.distance_m)} km` }] : []),
    { title: 'Moving time', value: hm(a.duration_s) }, { title: 'Start to finish', value: hm(a.elapsed_s) },
    ...(a.gain_m && a.group !== 'skiing' ? [{ title: 'Climbing', value: `${n0(a.gain_m)} m` }] : []),
    ...(a.loss_m && a.group === 'skiing' ? [{ title: 'Descent', value: `${n0(a.loss_m)} m` }] : []),
    ...(a.speed_kmh && a.group !== 'skiing' ? [a.group === 'running' ? { title: 'Pace', value: `${tr(`${pace(3600 / a.speed_kmh)} per km`)}` } : { title: 'Average speed', value: `${n1(a.speed_kmh)} km/h` }] : []),
    ...(a.top_speed_kmh ? [{ title: 'Top speed', value: `${n1(a.top_speed_kmh)} km/h` }] : []),
  ].map(r => ({ ...r, dot: colorOf(a.group) }))
  return (
    <div className="veil" onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) onClose() }}>
      <div className="card detail" role="dialog" aria-label={a.name || titleOf(y, a.group)} tabIndex={-1} ref={box}>
        <header><h2>{titleOf(y, a.group)}</h2><button className="quiet" onClick={onClose}>{tr('Close')}</button></header>
        <div className="detail-body">
          <div className="detail-side">
            <Big text={a.name || titleOf(y, a.group)} sub={facts(a)} />
            <Rows items={rows} />
          </div>
          {routes
            ? <div className="detail-main"><TileMap routes={routes} single move marks={marks} />{heights.length > 2 && <><h4>{tr('Elevation')}</h4><div className="detail-line"><Line area marks={['0 km', `${km(far / 2)} km`, `${km(far)} km`]} series={[{ name: 'Elevation', color: colorOf(a.group), format: v => `${n0(v)} m`, points: heights.map(p => ({ x: p[3] / far, y: p[2]!, label: `at ${km(p[3])} km` })) }]} /></div></>}</div>
            : <div className="detail-main empty"><p className="sub">{tr(a.has_track ? 'Loading the route…' : 'This activity has no GPS route.')}</p></div>}
        </div>
      </div>
    </div>
  )
}
