import { useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  DAYS, MONTHS, MONTH_NAMES, api, clock, colorOf, day, hm, km, measure, n0, n1, pace, short, weekday,
  type BodyMetric, type Fastest, type Ride, type Route, type Sport, type TrackPoint, type Year,
} from './api'
import { BodyFigure, HEAT_LEGEND, heat } from './Figure'
import { useSize } from './hooks'
import { tr } from './i18n'
import { TileMap } from './TileMap'
import { AsTable, Big, Blocks, Card, Donut, HBars, Line, Peaks, Ring, Rows, Slashed, Table, Tip, monthBlocks, type Detail, type Part, type RowItem, type Series } from './ui'

export type Ctx = { y: Year; routes: Route[] | null; full: boolean; open: (id: number) => void; go: (screen: string) => void }

export const titleOf = (y: Year, group: string) => tr([...y.chapters, ...y.also_did].find(c => c.id === group)?.title ?? group)
const perMonth = (y: Year) => y.months.filter(m => m.started).length

// ---------------------------------------------------------------- shared pieces

const cache = new Map<string, TrackPoint[] | null>()
export function useTrack(id: number | undefined, sample: boolean): TrackPoint[] | null {
  const key = `${sample}${id}`
  const [track, setTrack] = useState<TrackPoint[] | null>(cache.get(key) ?? null)
  useEffect(() => {
    if (id === undefined) return
    if (cache.has(key)) return setTrack(cache.get(key)!)
    let live = true
    api.activity(id, sample).then(a => { cache.set(key, a.track); if (live) setTrack(a.track) }, () => undefined)
    return () => { live = false }
  }, [id, key, sample])
  return track
}
export const forgetTracks = () => cache.clear()

/** The details that make sense for this activity, in one line */
export const facts = (a: Ride) => [
  a.distance_m && a.group !== 'skiing' && `${km(a.distance_m)} km`, hm(a.duration_s),
  a.group === 'skiing' ? a.loss_m && `${n0(a.loss_m)} m down` : a.gain_m && `${n0(a.gain_m)} m up`,
  a.group === 'running' && a.speed_kmh ? `${pace(3600 / a.speed_kmh)} per km` : a.speed_kmh && a.group !== 'skiing' && `${n1(a.speed_kmh)} km/h`,
  a.group === 'skiing' && a.top_speed_kmh && `${n0(a.top_speed_kmh)} km/h top speed`,
]

/** A mark every 1, 2, 5, 10 ... km, nine at most */
export function kmMarks(track: TrackPoint[] | null) {
  if (!track || track.length < 2) return []
  const far = track.at(-1)![3], step = [1, 2, 5, 10, 20, 50, 100].find(s => far / (s * 1000) <= 9.5) ?? 200
  return Array.from({ length: Math.floor(far / (step * 1000)) }, (_, i) => {
    const p = track.find(q => q[3] >= (i + 1) * step * 1000)!
    return { at: [p[0], p[1]] as [number, number], label: `${(i + 1) * step}` }
  })
}

export function RouteCard({ a, y, title, area, pill, open }: { a: Ride; y: Year; title: string; area?: string; pill?: string; open: Ctx['open'] }) {
  const track = useTrack(a.has_track === false ? undefined : a.id, y.sample)
  const routes = useMemo(() => (track && track.length > 1 ? [{ id: a.id, color: colorOf(a.group), points: track.map(p => [p[0], p[1]] as [number, number]) }] : null), [track, a])
  const marks = useMemo(() => kmMarks(track), [track])
  const mates = useMemo(() => (a.has_track ? [] : y.activities.filter(b => b.group === a.group).slice(-60)), [a, y])
  const [value, unit] = a.group === 'skiing' && a.loss_m ? [n0(a.loss_m), 'm down'] : a.distance_m ? [km(a.distance_m), 'km'] : [hm(a.duration_s), '']
  return (
    <Card title={title} pill={pill ?? short(a.date)} area={area} foot={a.has_track ? 'Garmin GPS. Shared images hide the first and last 500 m.' : 'Every session of the year, oldest first. Click one to open it.'}>
      <Big text={value} unit={unit} sub={[a.name || titleOf(y, a.group), ...facts(a).filter(f => f !== `${value} km` && f !== value)]} />
      {routes ? <TileMap routes={routes} single marks={marks} legend="Start" />
        : a.has_track ? <div className="spacer" />
          : <Blocks items={mates.map(b => ({ label: short(b.date), value: b.duration_s, tip: hm(b.duration_s) }))} color={colorOf(a.group)} hot={mates.findIndex(b => b.id === a.id)} onPick={i => open(mates[i].id)} />}
    </Card>
  )
}

function Sessions({ rows, y, open, area, title, n }: { rows: Ride[]; y: Year; open: Ctx['open']; area?: string; title: string; n: number }) {
  const list = useMemo(() => [...rows].reverse(), [rows])
  return (
    <Card title={title} pill="Newest first" area={area} foot="Click a row for its route and details">
      <Big value={n} unit="sessions" />
      <div className="scroll sessions" tabIndex={0}>
        <table>
          <thead><tr>{['Session', 'Date', 'km', 'Time', 'Climb'].map(h => <th key={h}>{tr(h)}</th>)}</tr></thead>
          <tbody>{list.map(a => (
            <tr key={a.id} onClick={() => open(a.id)}>
              <td><button onClick={e => { e.stopPropagation(); open(a.id) }}><i className="dot" style={{ background: colorOf(a.group) }} />{a.name || titleOf(y, a.group)}</button></td>
              <td>{short(a.date)}</td><td>{a.distance_m && a.group !== 'skiing' ? km(a.distance_m) : ''}</td><td>{hm(a.duration_s)}</td>
              <td>{a.gain_m && a.group !== 'skiing' ? n0(a.gain_m) : ''}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </Card>
  )
}

const weekBlocks = (y: Year) => y.weeks.map(w => ({ label: short(w.monday), value: w.value, tip: w.value ? hm(w.value) : 'a quiet week' }))

function sportParts(y: Year, go?: Ctx['go']): Part[] {
  const all = [...y.chapters, ...y.also_did].sort((a, b) => (b.duration_s ?? 0) - (a.duration_s ?? 0))
  const own = all.filter(c => colorOf(c.id) !== '#c9ced8'), rest = all.filter(c => colorOf(c.id) === '#c9ced8')
  const parts: Part[] = own.map(c => ({ name: c.title, value: c.duration_s ?? 0, color: colorOf(c.id), text: hm(c.duration_s ?? 0), onClick: go && (() => go(`sport-${c.id}`)) }))
  const other = rest.reduce((s, c) => s + (c.duration_s ?? 0), 0)
  if (rest.length) parts.push({ name: rest.length === 1 ? rest[0].title : 'Other sports', value: other, color: '#c9ced8', text: hm(other) })
  return parts
}

/** Days since 1 January of the year shown; a first week that began in December counts from 0 */
const doy = (iso: string, year: number) => Math.max(0, Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.UTC(year, 0, 1, 12)) / 86_400_000))

/** The year as one strip of months, with pins for the days worth remembering */
function Timeline({ y, area, open }: { y: Year; area: string; open: Ctx['open'] }) {
  const max = Math.max(...y.months.map(m => m.duration_s ?? 0), 1)
  const pins = useMemo(() => {
    const seen = new Set<number>()
    const r = y.records
    const found: [Ride | null, string][] = [[y.highlight, y.highlight?.name || 'Highlight'], [r.most_climbing, 'Most climbing'], [r.longest_run, 'Longest run'], [y.activities[0] ?? null, 'First one']]
    const list = found.flatMap(([a, title]) => (a && !seen.has(a.id) && seen.add(a.id) ? [{ a, title, x: (doy(a.date, y.year) + 0.5) / 365, level: 0 }] : [])).sort((p, q) => p.x - q.x)
    const ends = [-1, -1, -1]
    return list.map(p => {
      const level = Math.max(0, ends.findIndex(e => p.x - (p.x > 0.8 ? 0.2 : 0) > e))
      ends[level] = p.x + (p.x > 0.8 ? 0.01 : 0.21)
      return { ...p, level }
    })
  }, [y])
  if (useContext(AsTable)) return <Card title="Your year" area={area}><Table head={['Month', 'Activities', 'Time']} rows={y.months.map((m, i) => [MONTH_NAMES[i], m.count, m.duration_s ? hm(m.duration_s) : ''])} /></Card>
  return (
    <Card title="Your year on one line" pill={`${y.year}`} area={area} foot="Brighter months had more hours. Garmin activities.">
      <div className="timeline">
        <div className="pins">
          {pins.map((p, i) => (
            <button key={p.a.id} className={`pin l${p.level} ${p.x > 0.8 ? 'left' : ''}`} style={{ left: `${p.x * 100}%`, animationDelay: `${700 + i * 140}ms` }} onClick={() => open(p.a.id)}>
              <i style={{ borderColor: colorOf(p.a.group) }} /><b>{tr(p.title)}</b><code>{short(p.a.date)}{p.a.distance_m ? ` / ${km(p.a.distance_m)} km` : ''}</code>
            </button>
          ))}
        </div>
        <div className="strip">
          {y.months.map((m, i) => {
            const part = (m.duration_s ?? 0) / max
            return (
              <div key={i} style={{ flexGrow: new Date(y.year, i + 1, 0).getDate(), animationDelay: `${200 + i * 45}ms` }} title={m.duration_s ? `${MONTH_NAMES[i]}: ${hm(m.duration_s)}` : MONTH_NAMES[i]}>
                <i style={part > 0 ? { background: m.top ? colorOf(m.top) : undefined, opacity: 0.2 + 0.75 * part } : undefined} />
                <span>{m.top ? titleOf(y, m.top) : m.started ? tr('Quiet') : ''}</span>
              </div>
            )
          })}
        </div>
        <div className="ticks">{MONTHS.map((m, i) => <code key={m} style={{ flexGrow: new Date(y.year, i + 1, 0).getDate() }}>{m}</code>)}</div>
      </div>
    </Card>
  )
}

/** One square per day, coloured by the sport that took most time */
export function CalendarHeat({ y, until }: { y: Year; until?: number }) {
  const { ref, w, h } = useSize<HTMLDivElement>()
  const [tip, setTip] = useState<{ x: number; y: number; value: string; label: string } | null>(null)
  const start = (new Date(Date.UTC(y.year, 0, 1)).getUTCDay() + 6) % 7
  const days = useMemo(() => Array.from({ length: Math.round((Date.UTC(y.year + 1, 0, 1) - Date.UTC(y.year, 0, 1)) / 86_400_000) }, (_, i) => new Date(Date.UTC(y.year, 0, 1 + i)).toISOString().slice(0, 10)), [y.year])
  if (useContext(AsTable)) return <Table head={['Day', 'Time', 'Sport']} rows={Object.entries(y.calendar).sort().map(([d, c]) => [day(d), hm(c.minutes * 60), titleOf(y, c.group)])} />
  const cols = Math.ceil((days.length + start) / 7)
  const left = 30, cell = Math.min((w - left) / cols, ((h - 18) / 7) * 1.2), tall = Math.min((h - 18) / 7, cell * 1.3)
  const last = until ?? days.length
  return (
    <div className="plot" ref={ref}>
      {w > 0 && h > 40 && (
        <svg width={w} height={h} role="img" aria-label="Calendar of active days" onPointerLeave={() => setTip(null)}>
          {MONTHS.map((m, i) => <text key={m} className="mono" x={left + Math.floor((doy(`${y.year}-${String(i + 1).padStart(2, '0')}-01`, y.year) + start) / 7) * cell} y={10}>{m}</text>)}
          {[0, 2, 4].map(d => <text key={d} className="mono" x={0} y={18 + (d + 0.5) * tall + 3}>{DAYS[d]}</text>)}
          {days.map((d, i) => {
            const c = i <= last ? y.calendar[d] : undefined
            const px = left + Math.floor((i + start) / 7) * cell, py = 18 + ((i + start) % 7) * tall
            return <rect key={d} x={px} y={py} width={cell - 2.5} height={tall - 2.5} rx={Math.min(4, cell / 5)} fill={c ? colorOf(c.group) : '#fff'} opacity={c ? 0.4 + 0.6 * Math.min(1, c.minutes / 150) : d >= y.since && d <= y.as_of && i <= last ? 0.1 : 0.04}
              onPointerEnter={() => setTip({ x: px + cell / 2, y: Math.max(-30, py - 52), value: c ? hm(c.minutes * 60) : d < y.since ? 'No data yet' : 'Rest', label: `${short(d)}${c ? `, ${titleOf(y, c.group).toLowerCase()}` : ''}` })} />
          })}
        </svg>
      )}
      {tip && <Tip x={tip.x} w={w} y={tip.y} value={tip.value} label={tip.label} />}
    </div>
  )
}

const Legend = ({ y, groups }: { y: Year; groups: string[] }) => (
  <p className="keys">{groups.map(g => <span key={g}><i className="dot" style={{ background: colorOf(g) }} />{titleOf(y, g)}</span>)}</p>
)
const Grid = ({ kind, children }: { kind: string; children: ReactNode }) => <div className={`grid g-${kind}`}>{children}</div>

// --------------------------------------------------------------------- screens

function Opening({ y, open }: Ctx) {
  const t = y.totals, last = y.activities.at(-1)!
  return (
    <Grid kind="opening">
      <Timeline y={y} area="a" open={open} />
      <Card title="Activities" pill={`To ${short(y.as_of)}`} area="b"><Big value={t.count} unit="in total" sub={`On ${n0(t.active_days)} different days`} /><Blocks items={y.months.map((m, i) => ({ label: MONTHS[i], value: m.count, tip: `${m.count}` }))} color="#4d86ff" marks={[0, 6, 11]} /></Card>
      <Card title="Sports" pill="Most time first" area="c"><Big value={y.chapters.length + y.also_did.length} unit="different ones" />
        <Rows items={[...y.chapters, ...y.also_did].slice(0, 5).map(c => ({ title: c.title, value: `${c.count} ×`, dot: colorOf(c.id) }))} /></Card>
      <Card title="First and last" area="d"><Big value={y.span_days} unit="days apart" sub="From the first to the latest activity" />
        <Rows items={[y.activities[0], last].map(a => ({ title: a.name || titleOf(y, a.group), sub: `${weekday(a.date)}, ${day(a.date)}`, value: hm(a.duration_s), dot: colorOf(a.group), onClick: () => open(a.id) }))} /></Card>
    </Grid>
  )
}

function TotalsScreen({ y, go }: Ctx) {
  const t = y.totals, parts = sportParts(y, go), top = parts[0]
  const by = (pickValue: (s: Sport) => number | null, text: (v: number) => string) => {
    const rows = Object.entries(y.sports).flatMap(([g, s]) => { const v = g === 'skiing' ? null : pickValue(s); return v ? [{ g, v }] : [] }).sort((a, b) => b.v - a.v).slice(0, 4)
    return rows.map(r => ({ label: titleOf(y, r.g), value: r.v, max: rows[0].v, color: colorOf(r.g), text: text(r.v) }))
  }
  return (
    <Grid kind="totals">
      <Card title="Hours per week" pill={`${y.weeks.length} weeks`} area="a" foot="Garmin, time in motion. Ski lifts left out.">
        <Big value={(t.duration_s ?? 0) / 3600} unit="hours" sub={y.records.biggest_week ? `Biggest week: ${hm(y.records.biggest_week.value)}, from ${day(y.records.biggest_week.monday)}` : undefined} />
        <Blocks items={weekBlocks(y)} color="#4d86ff" hot={y.weeks.findIndex(w => w.monday === y.records.biggest_week?.monday)} />
      </Card>
      <Card title="Sport split" pill={hm(t.duration_s ?? 0)} area="b" foot="By time"><Big value={Math.floor((top.value / (t.duration_s || 1)) * 100)} unit={`% ${top.name.toLowerCase()}`} /><Donut parts={parts} /></Card>
      {t.distance_m && <Card title="Distance" area="c" foot="Without ski lifts and runs"><Big value={t.distance_m / 1000} unit="km" /><HBars rows={by(s => s.distance_m, v => `${km(v)} km`)} /></Card>}
      {t.gain_m && <Card title="Climbing" area="d" foot="Under your own power"><Big value={t.gain_m} unit="m up" /><HBars rows={by(s => s.gain_m, v => `${n0(v)} m`)} /></Card>}
      <Card title="Active days" area="e" foot={`Of ${n0(y.days_so_far)} days so far`}><Big value={t.active_days} unit="days" />
        <HBars rows={y.months.filter(m => m.started).sort((a, b) => b.active_days - a.active_days).slice(0, 4).map(m => ({ label: MONTHS[m.month - 1], value: m.active_days, max: 31, color: '#9be22b', text: `${m.active_days}` }))} /></Card>
    </Grid>
  )
}

export const distanceName = (metres: number) => (metres === 21098 ? 'Half marathon' : metres === 42195 ? 'Marathon' : `${metres / 1000} km`)
export const fastestName = (metres: number) => (metres < 21000 || metres === 40000 ? `Fastest ${metres / 1000} km` : `Fastest ${distanceName(metres).toLowerCase()}`)

function FastestCard({ list, area, open, color }: { list: Fastest[]; area: string; open: Ctx['open']; color: string }) {
  const main = list.find(f => f.metres === 5000) ?? list[0]
  return (
    <Card title="Fastest times" pill="Best stretch inside any run" area={area} foot={list.length < 4 ? 'Garmin. Pauses count, so this can be slower than your moving time.' : undefined}>
      <Big text={clock(main.seconds)} unit={distanceName(main.metres)} sub={[`${clock(main.pace_s_km)} per km`, day(main.activity.date)]} />
      <Rows items={list.filter(f => f !== main).map(f => ({ title: distanceName(f.metres), sub: `${clock(f.pace_s_km)} per km / ${day(f.activity.date)}`, value: clock(f.seconds), dot: color, onClick: () => open(f.activity.id) }))} />
    </Card>
  )
}

function SportScreen({ y, open, full, group }: Ctx & { group: string }) {
  const s = y.sports[group], color = colorOf(group), title = titleOf(y, group)
  const star = s.highlight && y.activities.find(a => a.id === s.highlight!.id)
  const [total, unit] = measure(s.metric, s.metric_total ?? 0)
  const text = (v: number) => measure(s.metric, v).join(' ').trim()
  const busiest = s.weekdays.indexOf(Math.max(...s.weekdays)), hour = s.hours.indexOf(Math.max(...s.hours))
  const best: RowItem[] = []
  const add = (t: string, a: Ride | null, value: Detail) => { if (a && value) best.push({ title: t, sub: day(a.date), value, dot: color, onClick: () => open(a.id) }) }
  if (group !== 'skiing') add('Longest distance', s.longest, s.longest?.distance_m && `${km(s.longest.distance_m)} km`)
  if (s.metric !== 'distance_m') add('Longest time', s.longest_time, s.longest_time && hm(s.longest_time.duration_s))
  if (group === 'cycling') s.fastest.forEach(f => add(fastestName(f.metres), f.activity, clock(f.seconds)))
  add('Most climbing', s.most_climbing, s.most_climbing?.gain_m && `${n0(s.most_climbing.gain_m)} m`)
  if (s.biggest_month) best.push({ title: 'Biggest month', sub: MONTH_NAMES[s.biggest_month.month - 1], value: text(s.biggest_month.value), dot: color })
  if (s.biggest_week) best.push({ title: 'Biggest week', sub: `From ${day(s.biggest_week.monday)}`, value: text(s.biggest_week.value), dot: color })
  const shades = ['', 'cc', '99', '77', '55', '44']
  return (
    <>
      <Grid kind="sport">
        {star && <RouteCard a={star} y={y} open={open} area="a" title={s.highlight!.chosen ? 'Highlight of the year' : s.metric === 'distance_m' ? 'Longest one' : 'Biggest day'} />}
        <Card title={s.metric === 'loss_m' ? 'Descent by month' : s.metric === 'distance_m' ? 'Distance by month' : 'Time by month'} pill={`${n0(s.count)} sessions`} area="b"
          foot={s.ski ? (s.ski.lifts_left_out ? 'Garmin ski runs. Lift rides are not counted.' : 'Garmin did not split runs and lifts, so time includes the lifts.') : 'Garmin activities'}>
          <Big value={s.metric === 'distance_m' ? s.metric_total! / 1000 : s.metric === 'loss_m' ? s.metric_total! : undefined} text={s.metric === 'duration_s' ? total : undefined} unit={unit + (s.metric === 'loss_m' ? ' down' : '')}
            sub={[`${n0(s.active_days)} days`, s.metric !== 'duration_s' && s.duration_s && `${hm(s.duration_s)} ${s.ski ? 'on the way down' : 'moving'}`,
              group === 'running' ? s.pace_s_km && `${pace(s.pace_s_km)} per km` : s.speed_kmh && group !== 'walking' && s.metric === 'distance_m' && `${n1(s.speed_kmh)} km/h ${group === 'cycling' ? 'outdoors' : ''}`,
              s.metric === 'duration_s' && s.average_s && `${hm(s.average_s)} on average`]} />
          <Blocks items={monthBlocks(s.months, text)} color={color} hot={s.biggest_month ? s.biggest_month.month - 1 : undefined} marks={[0, 3, 6, 9, 11]} />
        </Card>
        {s.kinds.length > 1
          ? <Card title="What kind" pill={`${s.kinds.length} types`} area="c"><Big value={Math.round((s.kinds.reduce((m, k) => Math.max(m, k.count), 0) / s.count) * 100)} unit={`% ${s.kinds.reduce((m, k) => (k.count > m.count ? k : m)).name.toLowerCase()}`} />
              <Donut parts={s.kinds.map((k, i) => ({ name: k.name, value: k.count, color: i ? (i % 2 ? '#ffffff' : color) + shades[i] : color, text: k.distance_m ? `${km(k.distance_m)} km` : `${k.count} ×` }))} /></Card>
          : <Card title="Which day" pill="Sessions" area="c"><Big text={DAYS[busiest]} unit="most often" /><Blocks items={s.weekdays.map((v, i) => ({ label: DAYS[i], value: v, tip: `${v} ×` }))} color={color} hot={busiest} marks={[0, 1, 2, 3, 4, 5, 6]} /></Card>}
        {group === 'running' && s.fastest.length ? <FastestCard list={s.fastest} area="d" open={open} color={color} /> : s.gain_m && s.triglavs && s.triglavs >= 0.5
          ? <Card title="Climbing" pill={`${n1(s.triglavs)} × Triglav`} area="d" foot="Triglav from sea level is 2,864 m"><Big value={s.gain_m} unit="m up" /><Peaks count={s.triglavs} color={color} /></Card>
          : s.ski
            ? <Card title="On the slopes" pill={`${s.active_days} days`} area="d"><Big value={s.top_speed_kmh ?? 0} unit="km/h top speed" /><Rows items={[...(s.ski.runs ? [{ title: 'Runs', value: n0(s.ski.runs), dot: color }] : []), { title: 'Days', value: `${s.active_days}`, dot: color }, { title: 'Descent per day', value: `${n0(s.ski.descent_per_day_m ?? 0)} m`, dot: color }]} /></Card>
            : <Card title="What time" pill="Starts by hour" area="d"><Big text={`${hour}:00`} unit="most often" /><Blocks items={s.hours.map((v, i) => ({ label: `${i}h`, value: v, tip: `${v} ×` }))} color={color} hot={hour} marks={[0, 6, 12, 18, 23]} /></Card>}
        <Card title="Best of" area="e"><Rows items={best.slice(0, 4)} /></Card>
      </Grid>
      {full && (
        <div className="more">
          {s.metric === 'distance_m' && <Card title={`${title}, added up`} pill={`${total} ${unit}`} area="auto / span 5"><Big value={s.count} unit="sessions" />
            <Line area from={0} marks={[short(y.since), short(y.as_of)]} series={[{ name: 'Total', color, format: v => `${n0(v)} km`, points: [{ x: 0, y: 0, label: day(y.since) }, ...s.cumulative.map(p => ({ x: (doy(p.date, y.year) - doy(y.since, y.year)) / Math.max(1, y.days_so_far - 1), y: p.total / 1000, label: day(p.date) }))] }]} /></Card>}
          <Sessions title="All sessions" rows={y.activities.filter(a => a.group === group)} n={s.count} y={y} open={open} area={s.metric === 'distance_m' ? 'auto / span 7' : 'auto / span 12'} />
        </div>
      )}
    </>
  )
}

function Also({ y, open }: Ctx) {
  const ids = new Set(y.also_did.map(c => c.id)), max = Math.max(...y.also_did.map(c => c.duration_s ?? 0), 1)
  return (
    <Grid kind="also">
      <Card title="Also did" pill="Fewer than 5 sessions" area="a"><Big value={y.also_sessions} unit="sessions" /><Rows items={y.also_did.map(c => ({ title: c.title, sub: `${c.count} ${c.count === 1 ? 'session' : 'sessions'}`, value: hm(c.duration_s ?? 0), dot: colorOf(c.id) }))} /></Card>
      <Card title="Time spent" area="b"><HBars rows={y.also_did.map(c => ({ label: c.title, value: c.duration_s ?? 0, max, color: colorOf(c.id), text: hm(c.duration_s ?? 0) }))} /></Card>
      <Card title="When" area="c"><Rows items={y.activities.filter(a => ids.has(a.group)).slice(-6).map(a => ({ title: a.name || titleOf(y, a.group), sub: day(a.date), value: hm(a.duration_s), dot: colorOf(a.group), onClick: () => open(a.id) }))} /></Card>
    </Grid>
  )
}

function Records({ y, open, full }: Ctx) {
  const r = y.records
  const rows: RowItem[] = []
  const ride = (title: string, a: Ride | null, value: Detail) => { if (a && value) rows.push({ title, sub: `${a.name || titleOf(y, a.group)} / ${day(a.date)}`, value, dot: colorOf(a.group), onClick: () => open(a.id) }) }
  if (y.highlight?.chosen && y.highlight.id !== r.longest_ride?.id) ride('Highlight', y.highlight, y.highlight.distance_m && `${km(y.highlight.distance_m)} km`)
  ride('Longest ride', r.longest_ride, r.longest_ride?.distance_m && `${km(r.longest_ride.distance_m)} km`)
  ride('Longest run', r.longest_run, r.longest_run?.distance_m && `${km(r.longest_run.distance_m)} km`)
  r.fastest_runs.filter(f => f.metres === 5000 || f.metres === 10000).forEach(f => ride(fastestName(f.metres), f.activity, clock(f.seconds)))
  ride('Most climbing', r.most_climbing, r.most_climbing?.gain_m && `${n0(r.most_climbing.gain_m)} m`)
  if (r.longest_day) rows.push({ title: 'Longest day', sub: `${weekday(r.longest_day.date)}, ${day(r.longest_day.date)}`, value: hm(r.longest_day.value), dot: '#ffffff' })
  if (r.biggest_month) rows.push({ title: 'Biggest month', sub: MONTH_NAMES[r.biggest_month.month - 1], value: hm(r.biggest_month.value), dot: '#ffffff' })
  if (r.biggest_week) rows.push({ title: 'Biggest week', sub: `From ${day(r.biggest_week.monday)}`, value: hm(r.biggest_week.value), dot: '#ffffff' })
  const top = r.longest_ride ?? y.highlight ?? r.most_climbing
  return (
    <>
      <Grid kind="records">
        <Card title="Records of the year" pill={`${y.year}`} area="a" foot="Skiing never counts as climbing: the lift did that"><Rows items={rows} /></Card>
        {top && <RouteCard a={y.activities.find(a => a.id === top.id)!} y={y} open={open} title={top === r.longest_ride ? 'Longest ride' : 'Biggest one'} area="b" />}
        {r.longest_streak && <Card title="Longest streak" pill={r.longest_streak.days > 1 ? `${short(r.longest_streak.from)} to ${short(r.longest_streak.to)}` : undefined} area="c"><Big value={r.longest_streak.days} unit={r.longest_streak.days === 1 ? 'day' : 'days in a row'} />
          <div className="beads">{Array.from({ length: Math.min(60, r.longest_streak.days) }, (_, i) => <i key={i} style={{ animationDelay: `${300 + i * 60}ms` }} />)}</div></Card>}
        <Card title="Every week" pill="Hours" area="d"><Blocks items={weekBlocks(y)} color="#ff4d7d" hot={y.weeks.findIndex(w => w.monday === r.biggest_week?.monday)} marks={[0]} /></Card>
      </Grid>
      {full && <div className="more"><Sessions title="Biggest days" rows={[...y.activities].sort((a, b) => a.duration_s - b.duration_s).slice(-15)} n={Math.min(15, y.activities.length)} y={y} open={open} area="auto / span 12" /></div>}
    </>
  )
}

const mapRoutes = (routes: Route[] | null) => (routes ?? []).map(r => ({ id: r.id, color: colorOf(r.group), points: r.points }))

function Routes({ y, routes, open, full }: Ctx) {
  const all = useMemo(() => mapRoutes(routes), [routes])
  const [only, setOnly] = useState<string | null>(null)
  const visible = useMemo(() => (only ? all.filter((_, i) => routes![i].group === only) : all), [all, only, routes])
  const [shown, setShown] = useState(0)
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  useEffect(() => {
    if (!visible.length) return
    if (full || calm) return setShown(visible.length)
    let frame = 0
    const from = performance.now() + 500, ms = Math.min(9000, 1500 + visible.length * 60)
    const tick = (now: number) => { const t = Math.min(1, Math.max(0, (now - from) / ms)); setShown(t * visible.length); if (t < 1) frame = requestAnimationFrame(tick) }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [visible, full, calm])
  const groups = [...new Set((routes ?? []).map(r => r.group))]
  const now = routes && routes[Math.min(routes.length - 1, Math.floor(shown))]
  return (
    <Grid kind="map">
      <Card title="Everywhere you went" pill={now && !full ? short(now.date) : `${all.length} routes`} area="a" foot="Garmin GPS. Drag to move, scroll to zoom, click a line to open it.">
        <TileMap routes={visible} shown={shown} move onPick={open} />
      </Card>
      <Card title="Routes" area="b"><Big value={y.routes} unit="with GPS" sub={y.without_gps > 0 ? `${y.without_gps} activities had no GPS` : 'Every activity had GPS'} /></Card>
      <Card title="By sport" pill={only ? 'Filtered' : undefined} area="c">
        <Rows items={groups.map(g => ({ title: titleOf(y, g), sub: only === g ? 'Click to show all' : undefined, value: `${routes!.filter(r => r.group === g).length}`, dot: colorOf(g), onClick: () => setOnly(o => (o === g ? null : g)) }))} />
      </Card>
    </Grid>
  )
}

const bodyValue = (m: BodyMetric, v: number) => (m.id === 'sleep' ? hm(v * 3600) : m.id === 'steps' ? n0(v) : m.id === 'weight' ? `${n1(v)} kg` : `${n0(v)}${m.unit ? ` ${m.unit}` : ''}`)
const BODY_COLOR: Record<string, string> = { sleep: '#a08bff', hrv: '#3fd6a0', rhr: '#ff4d7d', stress: '#ffb13d', battery: '#4cc9f0', steps: '#a6e22e', vo2run: '#ff4d7d', vo2bike: '#4d86ff', weight: '#ffffff' }
const spread = (m: BodyMetric, year: number) => [doy(m.weeks[0].monday, year), Math.max(1, doy(m.weeks.at(-1)!.monday, year) - doy(m.weeks[0].monday, year))]
const bodyMarks = (m: BodyMetric) => (m.weeks.length > 2 ? [m.weeks[0], m.weeks[Math.floor(m.weeks.length / 2)], m.weeks.at(-1)!] : m.weeks).map(w => short(w.monday))
const bodySeries = (m: BodyMetric, year: number): Series[] => [{ name: m.label, color: BODY_COLOR[m.id], format: v => bodyValue(m, v), points: m.weeks.map(w => ({ x: (doy(w.monday, year) - spread(m, year)[0]) / spread(m, year)[1], y: w.mean, label: `week of ${short(w.monday)}` })) }]
const extremes = (m: BodyMetric) => m.best && m.worst && `${m.judged ? 'Best' : 'Highest'} week ${short(m.best.monday)}, ${m.judged ? 'worst' : 'lowest'} ${short(m.worst.monday)}`

function BodyScreen({ y, full }: Ctx) {
  const b = y.body!, [first, second, third, ...rest] = b.metrics
  return (
    <>
      <Grid kind={third ? 'body' : second ? 'body2' : 'body1'}>
        <Card title="Your year in averages" pill="Watch data" dot="#9be22b" area="a" foot={`${doy(b.since, y.year) - doy(y.since, y.year) > 14 ? `Watch data starts on ${day(b.since)}. ` : ''}A description, not medical advice.`}>
          <div className={b.sleep_score ? 'readiness' : ''}>
            {b.sleep_score && <Ring value={b.sleep_score} label="sleep score" />}
            <Rows items={b.metrics.slice(0, full ? 9 : 6).map(m => ({ title: m.label, sub: `${n0(m.days)} ${m.id === 'sleep' || m.id === 'hrv' ? 'nights' : 'days'}`, value: bodyValue(m, m.mean), dot: BODY_COLOR[m.id] }))} />
          </div>
          <h4>{tr(`${first.label}, week by week`)}</h4>
          <Blocks items={first.weeks.map(w => ({ label: short(w.monday), value: w.mean, tip: bodyValue(first, w.mean) }))} color="#9be22b" hot={first.weeks.findIndex(w => w.monday === first.best?.monday)} />
        </Card>
        {second && <Card title={second.label} pill="Weekly mean" area="b" foot={extremes(second) || undefined}><Big value={second.mean} unit={second.unit || 'on average'} format={second.id === 'sleep' || second.id === 'weight' ? n1 : n0} /><Line marks={bodyMarks(second)} series={bodySeries(second, y.year)} /></Card>}
        {third && <Card title={third.label} area="c" foot={extremes(third) || undefined}><Big value={third.mean} unit={third.unit || 'on average'} /><Line marks={bodyMarks(third)} series={bodySeries(third, y.year)} /></Card>}
        {third && <Card title="Best and worst weeks" area="d"><Rows items={b.metrics.filter(m => m.judged && m.best && m.worst).slice(0, 4).map(m => ({ title: m.label, sub: `${short(m.best!.monday)} / ${short(m.worst!.monday)}`, value: `${bodyValue(m, m.best!.mean)} / ${bodyValue(m, m.worst!.mean)}`, dot: BODY_COLOR[m.id] }))} /></Card>}
      </Grid>
      {full && rest.length > 0 && <div className="more">{rest.map(m => <Card key={m.id} title={m.label} pill={`${n0(m.days)} days`} area="auto / span 4" foot={extremes(m) || undefined}><Big value={m.mean} unit={m.unit || 'on average'} format={m.id === 'weight' ? n1 : n0} /><Line marks={bodyMarks(m)} series={bodySeries(m, y.year)} /></Card>)}</div>}
    </>
  )
}

function MusclesScreen({ y }: Ctx) {
  const m = y.muscles!
  const [hover, setHover] = useState<string | null>(null)
  const name = (k: string) => k.replace('_', ' ').replace(/^./, c => c.toUpperCase())
  const max = Math.max(...Object.values(m.by_muscle))
  return (
    <Grid kind="muscles">
      <Card title="Muscle map" pill={`${m.sessions} gym ${m.sessions === 1 ? 'session' : 'sessions'}`} area="a" foot="Every set your watch recorded counts as a hard set">
        <Big value={hover ? undefined : m.sets} text={hover ? `${m.by_muscle[hover] ?? 0}` : undefined} unit={hover ? `sets for ${name(hover).toLowerCase()}` : 'hard sets'} />
        <BodyFigure sets={m.by_muscle} onHover={setHover} />
        <p className="keys">{HEAT_LEGEND.map(([t, c]) => <span key={t}><i className="dot" style={{ background: c }} />{tr(t)}</span>)}</p>
      </Card>
      <Card title="Hard sets per muscle" pill={`Based on ${m.sessions} ${m.sessions === 1 ? 'session' : 'sessions'}`} area="b"><HBars rows={Object.entries(m.by_muscle).slice(0, 8).map(([k, v]) => ({ label: name(k), value: v, max, color: heat(v), text: `${v}` }))} /></Card>
      <Card title={m.volume_kg ? 'Weight moved' : 'Sets by month'} area="c" foot={m.volume_kg ? 'Weight times repetitions' : undefined}><Big value={m.volume_kg ?? m.sets} unit={m.volume_kg ? 'kg' : 'sets'} /><Blocks items={monthBlocks(m.months, v => `${v} sets`)} color="#a08bff" marks={[0, 6, 11]} /></Card>
      <Card title="Exercises" pill={`${m.exercises.length}`} area="d"><Rows items={m.exercises.slice(0, 6).map(e => ({ title: e.name, value: `${e.sets} × ${Math.round(e.reps / e.sets) || '-'}${e.max_kg ? ` @ ${n0(e.max_kg)} kg` : ''}`, dot: '#a08bff' }))} /></Card>
    </Grid>
  )
}

function Months({ y, go }: Ctx) {
  const max = Math.max(...y.months.map(m => m.duration_s ?? 0), 1)
  return (
    <Grid kind="months">
      <Card title={`${y.year}, day by day`} pill={`${n0(y.totals.active_days)} active days`} area="a"><CalendarHeat y={y} /><Legend y={y} groups={[...new Set(Object.values(y.calendar).map(c => c.group))].filter(g => colorOf(g) !== '#c9ced8')} /></Card>
      <Card title="Month by month" pill={`${perMonth(y)} months`} area="b" foot="Bar height is time. The colour is the sport that took most of it."
        action={{ label: 'Play the whole year', run: () => go('replay') }}>
        <div className="boxes">
          {y.months.map((m, i) => (
            <div key={i} className={m.duration_s === max ? 'best' : ''} style={{ animationDelay: `${250 + i * 50}ms` }}>
              <b>{MONTHS[i]}</b><code>{m.count ? `${m.count} ×` : ' '}</code>
              <span><i style={{ height: `${((m.duration_s ?? 0) / max) * 100}%`, background: m.top ? colorOf(m.top) : undefined }} /></span>
              <code>{m.duration_s ? hm(m.duration_s).replace(/ \d\d$/, '') : m.started ? tr('rest') : ''}</code>
            </div>
          ))}
        </div>
      </Card>
    </Grid>
  )
}

function Persona({ y }: Ctx) {
  const p = y.persona!, won = p.rules[0]
  const show = (r: typeof won, v: number) => (r.id === 'goat' ? `${n0(v)} m` : `${Math.round(v * 100)}%`)
  return (
    <Grid kind="persona">
      <Card title="Your type" pill="1 of 8" area="a" foot="Picked by simple rules, shown on the right">
        <p className="persona">{tr(p.name.replace(/^the /, ''))}</p>
        <p className="sub">{tr(p.id === 'free' ? 'No single habit stood out, so no label sticks. That is a type too.' : `${won.label}: ${show(won, won.value)}. The bar for this type is ${show(won, won.needed)}, and you cleared it by the widest margin.`)}</p>
        <div className="spacer" />
        <Rows items={[{ title: 'Activities looked at', value: n0(y.totals.count) }, { title: 'Sports', value: `${y.chapters.length + y.also_did.length}` }, { title: 'Types you qualified for', value: `${p.rules.filter(r => r.score >= 1).length}` }]} />
      </Card>
      <Card title="How close you came to each type" pill="Line = needed" area="b" foot="The type furthest past its line wins">
        <HBars rows={p.rules.map(r => ({ label: r.name.replace(/^the /, ''), value: r.score, max: Math.max(1.6, p.rules[0].score * 1.05), mark: 1, color: r.id === p.id ? '#8fa2ff' : 'rgba(255,255,255,.62)', text: show(r, r.value) }))} />
        <Table head={['Type', 'What counts', 'Needed']} rows={p.rules.map(r => [r.name.replace(/^the /, ''), r.label, show(r, r.needed)])} />
      </Card>
    </Grid>
  )
}

function Closing({ y, go }: Ctx) {
  const t = y.totals
  return (
    <Grid kind="closing">
      <Card title="Time" area="a"><Big value={(t.duration_s ?? 0) / 3600} unit="hours" sub={`${n0(t.active_days)} active days`} /><Blocks items={weekBlocks(y)} color="#4d86ff" marks={[]} /></Card>
      <Card title={t.distance_m ? 'Distance' : 'Activities'} area="b"><Big value={t.distance_m ? t.distance_m / 1000 : t.count} unit={t.distance_m ? 'km' : 'in total'} sub={t.gain_m ? `${n0(t.gain_m)} m of climbing` : undefined} /><Blocks items={y.months.map((m, i) => ({ label: MONTHS[i], value: m.distance_m ?? m.count, tip: m.distance_m ? `${km(m.distance_m)} km` : `${m.count}` }))} color="#3fd6a0" marks={[]} /></Card>
      <Card title="You were" area="c"><p className="persona small">{tr(y.persona ? y.persona.name.replace(/^the /, '') : `${n0(t.count)} activities`)}</p>{y.highlight && <Rows items={[{ title: y.highlight.name || 'Highlight', sub: day(y.highlight.date), value: y.highlight.distance_m ? `${km(y.highlight.distance_m)} km` : hm(y.highlight.duration_s), dot: colorOf(y.highlight.group) }]} />}</Card>
      <Card title="Your sports" area="d"><Donut parts={sportParts(y)} /></Card>
      <Card title="What now" area="e"><p className="sub">{tr('Every number here can be opened, filtered and hovered in the dashboard.')}</p><div className="spacer" />
        <div className="row"><button className="main" onClick={() => go('overview')}>{tr('Explore the dashboard')}</button><button onClick={() => go('replay')}>{tr('Replay the year')}</button></div></Card>
    </Grid>
  )
}

function Overview({ y, go, open }: Ctx) {
  const t = y.totals, parts = sportParts(y), r = y.records
  return (
    <>
      <Grid kind="overview">
        <Card title="Hours per week" pill={`${y.weeks.length} weeks`} area="a" foot="Garmin, time in motion"><Big value={(t.duration_s ?? 0) / 3600} unit="hours" sub={[t.distance_m && `${km(t.distance_m)} km`, t.gain_m && `${n0(t.gain_m)} m up`, `${n0(t.count)} activities`]} /><Blocks items={weekBlocks(y)} color="#4d86ff" hot={y.weeks.findIndex(w => w.monday === r.biggest_week?.monday)} /></Card>
        <Sessions title="Sessions" rows={y.activities} n={y.activities.length} y={y} open={open} area="b" />
        <Card title="Sport split" pill={hm(t.duration_s ?? 0)} area="c"><Donut parts={parts} /></Card>
        <Card title="Longest streak" pill={r.longest_streak ? short(r.longest_streak.from) : undefined} area="d"><Big value={r.longest_streak?.days ?? 0} unit="days in a row" /><div className="beads">{Array.from({ length: Math.min(40, r.longest_streak?.days ?? 0) }, (_, i) => <i key={i} style={{ animationDelay: `${300 + i * 60}ms` }} />)}</div></Card>
      </Grid>
      <div className="more">
        <Card title={`${y.year}, day by day`} pill={`${n0(t.active_days)} active days`} area="auto / span 12"><CalendarHeat y={y} /></Card>
        <Timeline y={y} area="auto / span 7" open={open} />
        <Card title="Sports" area="auto / span 5" foot="Click one to open it"><Rows items={[...y.chapters.map(c => ({ title: c.title, sub: `${c.count} sessions`, value: hm(c.duration_s ?? 0), dot: colorOf(c.id), onClick: () => go(`sport-${c.id}`) })), ...y.also_did.map(c => ({ title: c.title, sub: `${c.count} ${c.count === 1 ? 'session' : 'sessions'}`, value: hm(c.duration_s ?? 0), dot: colorOf(c.id) }))]} /></Card>
      </div>
    </>
  )
}

/** The small lines above and below the headline */
export function intro(y: Year, screen: string): [string, Detail[]] {
  const t = y.totals, until = `${weekday(y.as_of)} ${day(y.as_of)} ${y.year}`
  if (screen.startsWith('sport-')) {
    const g = screen.slice(6), s = y.sports[g]
    return [`${titleOf(y, g)} / ${day(y.since)} to ${day(y.as_of)} ${y.year}`, [`${n0(s.count)} sessions on ${n0(s.active_days)} days`, s.duration_s && `${hm(s.duration_s)} ${s.ski?.lifts_left_out ? 'of skiing, lifts not counted' : ['cycling', 'running', 'walking'].includes(g) ? 'moving' : 'in total'}`, s.gain_m && `${n0(s.gain_m)} m of climbing`, s.ski?.runs && `${n0(s.ski.runs)} runs`]]
  }
  const m = y.muscles, b = y.body, r = y.records, late = !y.since.endsWith('-01-01')
  const map: Record<string, [string, Detail[]]> = {
    opening: [until, [late && `Garmin data starts on ${day(y.since)}`, `${y.chapters.length} sports with their own chapter`, 'Space or arrow keys to move on']],
    totals: [late ? `${day(y.since)} to ${day(y.as_of)} ${y.year}` : `${y.year} in totals`, [`${n0(t.count)} activities`, t.distance_m && `${km(t.distance_m)} km`, t.gain_m && `${n0(t.gain_m)} m of climbing`]],
    overview: [until, [late && `Garmin data starts on ${day(y.since)}`, `${n0(t.count)} activities`, t.distance_m && `${km(t.distance_m)} km`, r.longest_streak && `Longest streak ${r.longest_streak.days} days`]],
    also: [`${y.year}, the short ones`, [`${y.also_sessions} sessions`, 'Sports with fewer than 5 sessions']],
    records: [`Records and biggest days / ${y.year}`, [r.longest_streak && `Longest streak ${r.longest_streak.days} days`, r.biggest_week && `Biggest week ${hm(r.biggest_week.value)}`]],
    routes: [`Routes / ${y.year}`, [`${n0(y.routes)} of ${n0(t.count)} activities have GPS`, 'Drawn in date order']],
    map: [`Map / ${y.year}`, [`${n0(y.routes)} of ${n0(t.count)} activities have GPS`, 'Click a line to open it']],
    body: [`Body and recovery / ${y.year}`, b ? b.metrics.slice(0, 3).map(x => `${x.label} ${bodyValue(x, x.mean)}`) : []],
    muscles: [`Muscles / ${y.year} in the gym`, m ? [`Based on ${m.sessions} gym ${m.sessions === 1 ? 'session' : 'sessions'}`, `${n0(m.sets)} sets recorded${m.gym_time_s ? ` in ${hm(m.gym_time_s)} at the gym` : ''}`, m.volume_kg && `${n0(m.volume_kg)} kg moved`] : []],
    months: [`Month by month / ${y.year}`, [`${n0(t.active_days)} active days`, r.biggest_month && `${MONTH_NAMES[r.biggest_month.month - 1]} was the biggest`]],
    persona: [`Your ${y.year} type`, [`Based on ${n0(t.count)} activities`, 'Eight types, simple rules']],
    closing: [`${y.year} / the summary`, [`${n0(t.count)} activities`, `${n0(t.active_days)} active days`, `${y.chapters.length + y.also_did.length} sports`]],
    replay: [`Replay / ${y.year}`, ['Drag the slider or press play', 'Map, totals and calendar move together']],
  }
  return map[screen] ?? [until, []]
}

export function Head({ y, screen }: { y: Year; screen: string }) {
  const [eyebrow, parts] = intro(y, screen)
  const line = y.headlines[screen === 'map' ? 'routes' : screen]
  return (
    <div className="head">
      <p className="eyebrow">{tr(eyebrow)}</p>
      {line && <h1>{line.white} <em>{line.accent}</em></h1>}
      <p className="context"><Slashed parts={parts} /></p>
    </div>
  )
}

export function Screen({ id, ...c }: Ctx & { id: string }) {
  if (id.startsWith('sport-')) return <SportScreen {...c} group={id.slice(6)} />
  switch (id) {
    case 'opening': return <Opening {...c} />
    case 'totals': return <TotalsScreen {...c} />
    case 'also': return <Also {...c} />
    case 'records': return <Records {...c} />
    case 'routes': case 'map': return <Routes {...c} />
    case 'body': return <BodyScreen {...c} />
    case 'muscles': return <MusclesScreen {...c} />
    case 'months': return <Months {...c} />
    case 'persona': return <Persona {...c} />
    case 'closing': return <Closing {...c} />
    default: return <Overview {...c} />
  }
}
