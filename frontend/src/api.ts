import { MONTHS, SL_MONTHS_OF, SL_WEEKDAYS, lang, type Lang } from './i18n'

export type Ride = {
  id: number; name: string; date: string; time: string; type_key: string; group: string
  distance_m: number | null; gain_m: number | null; loss_m: number | null; top_speed_kmh: number | null
  duration_s: number; elapsed_s: number; speed_kmh: number | null; has_gps: boolean; has_track?: boolean
}
export type Star = Ride & { chosen: boolean }
export type Metric = 'distance_m' | 'duration_s' | 'loss_m'
export type Totals = { count: number; active_days: number; duration_s: number | null; distance_m: number | null; gain_m: number | null }
export type Fastest = { metres: number; seconds: number; pace_s_km: number; activity: Ride }
export type Sport = Totals & {
  loss_m: number | null; metric: Metric; metric_total: number | null; months: number[]
  biggest_month: { month: number; value: number } | null; biggest_week: { monday: string; value: number } | null
  kinds: { name: string; count: number; distance_m: number; duration_s: number }[]
  cumulative: { date: string; total: number }[]
  speed_kmh: number | null; pace_s_km: number | null; triglavs: number | null; top_speed_kmh: number | null
  most_climbing: Ride | null; longest: Ride | null; longest_time: Ride | null; average_s: number | null
  weekdays: number[]; hours: number[]; highlight: Star | null; fastest: Fastest[]; ski: { runs: number | null; lifts_left_out: boolean; descent_per_day_m: number | null } | null
}
export type ChapterRow = { id: string; title: string; count: number; duration_s: number | null }
export type Month = Totals & { month: number; started: boolean; top: string | null; longest: Ride | null }
export type BodyMetric = {
  id: string; label: string; unit: string; judged: boolean; mean: number; days: number
  weeks: { monday: string; mean: number; days: number }[]
  best: { monday: string; mean: number } | null; worst: { monday: string; mean: number } | null
}
export type Muscles = {
  sessions: number; gym_time_s: number | null; sets: number; reps: number; volume_kg: number | null; months: number[]
  by_muscle: Record<string, number>; exercises: { name: string; sets: number; reps: number; max_kg: number | null }[]
}
export type Photo = { id: string; brightness: number; chosen: boolean }
export type Headline = { white: string; accent: string }
export type Year = {
  year: number; since: string; as_of: string; sample: boolean; totals: Totals; story: string[]; headlines: Record<string, Headline>
  sports: Record<string, Sport>; chapters: ChapterRow[]; also_did: ChapterRow[]
  records: {
    longest_ride: Ride | null; longest_run: Ride | null; most_climbing: Ride | null; longest_day: { date: string; value: number } | null
    longest_streak: { days: number; from: string; to: string } | null; fastest_runs: Fastest[]
    biggest_week: { monday: string; value: number } | null; biggest_month: { month: number; value: number } | null
  }
  months: Month[]; weeks: { monday: string; value: number }[]; calendar: Record<string, { minutes: number; group: string }>
  highlight: Star | null; body: { metrics: BodyMetric[]; since: string; sleep_score: number | null; nights: number } | null
  muscles: Muscles | null; persona: { id: string; name: string; rules: { id: string; name: string; label: string; value: number; needed: number; score: number }[] } | null
  replay: { count: number[]; active_days: number[]; duration_s: number[]; distance_m: number[]; gain_m: number[] }
  span_days: number; days_so_far: number; also_sessions: number; without_gps: number
  routes: number; activities: Ride[]; photos: Record<string, Photo>
}
/** [lat, lon, elevation m, distance m, unix time] */
export type TrackPoint = [number, number, number | null, number, number | null]
export type Route = { id: number; group: string; date: string; points: [number, number][] }
export type Sync = {
  state: 'idle' | 'running' | 'waiting' | 'done' | 'stopped' | 'error'
  step: string; done: number; total: number; warnings: string[]; error: string | null
  key_rejected: boolean; resume_at: number | null
}
export type Status = {
  year: number; has_key: boolean; activities: number; last_sync: string | null; sync: Sync; highlight: string
}
export type PhotoInfo = { id: string; taken: string | null }

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let r: Response
  try {
    r = await fetch(`/api/${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error('The app is not running any more. Start it again and reload this page.')
  }
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new Error(typeof data?.detail === 'string' ? data.detail : `Something went wrong (${r.status}).`)
  return data as T
}

export const api = {
  status: () => call<Status>('status'),
  saveKey: (key: string) => call('key', 'POST', { key }),
  sync: () => call('sync', 'POST'),
  stop: () => call('sync/stop', 'POST'),
  year: (sample: boolean, language: Lang) => call<Year>(`year?sample=${sample}&lang=${language}`),
  routes: (sample: boolean, trim = false) => call<Route[]>(`routes?sample=${sample}&trim=${trim}`),
  activity: (id: number, sample: boolean, trim = false) => call<Ride & { track: TrackPoint[] | null }>(`activity/${id}?sample=${sample}&trim=${trim}`),
  photos: () => call<PhotoInfo[]>('photos'),
  choosePhoto: (screen: string, photo_id: string | null) => call('photo', 'PUT', { screen, photo_id }),
  chooseHighlight: (text: string) => call('highlight', 'PUT', { text }),
}

// Formatting only. Every number itself comes from the backend's stats module.
const digits = (locale: string, n: number) => new Intl.NumberFormat(locale, { minimumFractionDigits: n, maximumFractionDigits: n, useGrouping: 'always' })
const NUMBERS = { en: [digits('en-GB', 0), digits('en-GB', 1)], sl: [digits('sl-SI', 0), digits('sl-SI', 1)] }
export const n0 = (v: number) => NUMBERS[lang][0].format(v)
export const n1 = (v: number) => NUMBERS[lang][1].format(v)
export const km = (m: number) => (m < 99_950 ? n1(m / 1000) : n0(m / 1000))
export const hm = (s: number) => {
  const min = Math.round(s / 60)
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`
}
/** A race time: 25:30 or 1:05:19. Cut, not rounded, like a stopwatch. */
export const clock = (s: number) => {
  const [h, m, sec] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), Math.floor(s % 60)].map(String)
  return h === '0' ? `${m}:${sec.padStart(2, '0')}` : `${h}:${m.padStart(2, '0')}:${sec.padStart(2, '0')}`
}
export const pace = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`
const at = (iso: string) => new Date(`${iso}T12:00:00`)
export const day = (iso: string) => lang === 'sl' ? `${at(iso).getDate()}. ${SL_MONTHS_OF[at(iso).getMonth()]}` : at(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
export const short = (iso: string) => lang === 'sl' ? `${at(iso).getDate()}. ${MONTHS[at(iso).getMonth()]}` : at(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).replace('Sept', 'Sep')
export const weekday = (iso: string) => lang === 'sl' ? SL_WEEKDAYS[at(iso).getDay()] : at(iso).toLocaleDateString('en-GB', { weekday: 'long' })
export { DAYS, MONTHS, MONTH_NAMES } from './i18n'

/** A sport's main number with its unit */
export const measure = (metric: Metric, v: number): [string, string] =>
  metric === 'distance_m' ? [km(v), 'km'] : metric === 'loss_m' ? [n0(v), 'm'] : v < 3600 * 10 ? [hm(v), ''] : [n0(v / 3600), 'hours']

// Fixed per sport, in an order checked for colour-blind safety
const COLORS: Record<string, string> = {
  cycling: '#4d86ff', running: '#ff4d7d', walking: '#3fd6a0', strength: '#a08bff', tennis: '#a6e22e', skiing: '#4cc9f0', disc_golf: '#ffb13d', golf: '#ffb13d',
}
export const colorOf = (group: string) => COLORS[group] ?? '#c9ced8'
export const SPORT_ORDER = Object.keys(COLORS)
