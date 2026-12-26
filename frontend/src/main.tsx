import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import { api, day, type Photo, type PhotoInfo, type Route, type Status, type Year } from './api'
import { Connect } from './Connect'
import { ActivityPanel, Replay } from './extras'
import { calm } from './hooks'
import { lang as startLang, setLang, tr } from './i18n'
import { paintScene } from './scene'
import { Head, Screen, forgetTracks, titleOf } from './screens'
import { ShareDialog } from './share'
import './styles.css'
import { AsTable } from './ui'

const ICONS: Record<string, ReactNode> = {
  overview: <><circle cx="12" cy="12" r="3.6" /><path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7" /></>,
  'sport-cycling': <><circle cx="5.5" cy="16.5" r="3.5" /><circle cx="18.5" cy="16.5" r="3.5" /><path d="M5.5 16.5 9 9h6l3.5 7.5M9 9l3.5 7.5h-7M12.5 16.5 15 9l-1-3h2.5M7.5 7H10" /></>,
  'sport-running': <><circle cx="15" cy="4.5" r="1.8" /><path d="m7 9 4-2 3 2.5-2.5 4L15 16v5M11.5 13.5 9 17l-4 .5M14 9.5l2 2.5h3" /></>,
  'sport-walking': <><circle cx="12.5" cy="4.5" r="1.8" /><path d="M12.5 8.5 11 14l3 3 1 4M11 14l-2 3-2 4M12.5 8.5 9 10.5 8 14M12.5 8.5l2 3 2.5 1" /></>,
  'sport-skiing': <><circle cx="16" cy="4.8" r="1.8" /><path d="M4 16.5 20 21M8 7.5l5 2-2 4 3.5 5M13 9.5l4 1" /></>,
  'sport-tennis': <><circle cx="12" cy="12" r="8" /><path d="M5.8 7c3.4 2.6 3.4 7.4 0 10M18.2 7c-3.4 2.6-3.4 7.4 0 10" /></>,
  'sport-disc_golf': <><path d="M12 3v18M7 21h10M6 13h12l-1.500 3.500h-9zM7 5h10M7.500 5l3 8M16.500 5l-3 8" /></>,
  'sport-strength': <><path d="M3 12h18M6 8v8M18 8v8M3.600 10v4M20.400 10v4" /></>,
  sport: <><path d="M4 13h3.500l2.500-7 4 12 2.500-5H20" /></>,
  map: <><path d="M12 21s-6.500-5.600-6.500-11a6.500 6.500 0 0 1 13 0c0 5.400-6.500 11-6.500 11z" /><circle cx="12" cy="10" r="2.300" /></>,
  body: <><path d="M12 20s-7.500-4.600-7.500-10.200A4.200 4.200 0 0 1 12 7.300a4.200 4.200 0 0 1 7.500 2.500C19.500 15.400 12 20 12 20z" /></>,
  muscles: <><circle cx="12" cy="4.600" r="2" /><path d="M12 8c-3 0-5 1-5.500 5M12 8c3 0 5 1 5.500 5M9.500 9v6l-.5 6M14.500 9v6l.5 6M9.500 15h5" /></>,
  records: <><path d="M6 21V4M6 5h11l-2.500 3.500L17 12H6" /></>,
  replay: <><circle cx="12" cy="12" r="8.200" /><path d="M10 8.800v6.400l5-3.200z" /></>,
  table: <><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M4 10h16M4 14.500h16M10 10v9" /></>,
  photo: <><rect x="3.500" y="5" width="17" height="14" rx="2.500" /><circle cx="8.500" cy="10" r="1.500" /><path d="m4 17 5-4 3.500 2.800L16 12l4.500 4" /></>,
  connect: <><rect x="7" y="6" width="10" height="12" rx="3" /><path d="M9 6l.6-3h4.800l.6 3M9 18l.6 3h4.800l.6-3M12 10v2.500l1.500 1" /></>,
  share: <><path d="M12 15V4M8 7.500 12 3.500l4 4M5 13v5.500A1.500 1.500 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500V13" /></>,
}

const Icon = ({ name }: { name: string }) => <svg viewBox="0 0 24 24" aria-hidden>{ICONS[name] ?? ICONS.sport}</svg>
const DockButton = ({ icon, label, on, onClick }: { icon: string; label: string; on?: boolean; onClick: () => void }) => (
  <button className={on ? 'on' : ''} aria-label={tr(label)} aria-pressed={on} onClick={onClick}><Icon name={icon} /><span>{tr(label)}</span></button>
)

type LayerInfo = { key: string; screen: string; photo?: Photo }
/** Photo or painted landscape. The new one fades in over the old one. */
function Backdrop({ screen, photo }: { screen: string; photo?: Photo }) {
  const key = photo?.id ?? `scene:${screen}`
  const [layers, setLayers] = useState<LayerInfo[]>([])
  useEffect(() => setLayers(l => (l.at(-1)?.key === key ? l : [...l.filter(x => x.key !== key).slice(-1), { key, screen, photo }])), [key, screen, photo])
  return <div className="backdrop" aria-hidden>{layers.map(l => <Layer key={l.key} screen={l.screen} photo={l.photo} />)}<i /></div>
}
function Layer({ screen, photo }: { screen: string; photo?: Photo }) {
  const [ready, setReady] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = canvas.current
    if (!c) return
    paintScene(c.getContext('2d')!, c.width, c.height, screen)
    setReady(true)
  }, [screen])
  if (!photo) return <canvas ref={canvas} width={1600} height={1000} className={ready ? 'shown' : ''} />
  return <img src={`/api/photos/${photo.id}`} alt="" className={ready ? 'shown' : ''} onLoad={() => setReady(true)} style={{ filter: `brightness(${1 - 0.42 * photo.brightness})` }} />
}

function PhotoPanel({ y, screen, highlight, onChange, onClose }: { y: Year; screen: string; highlight: string; onChange: () => Promise<void>; onClose: () => void }) {
  const [photos, setPhotos] = useState<PhotoInfo[] | null>(null)
  const [text, setText] = useState(highlight)
  const [problem, setProblem] = useState<string | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const run = (work: Promise<unknown>) => work.then(onChange).then(() => setProblem(null), e => setProblem((e as Error).message))
  const now = y.photos[screen]
  useEffect(() => {
    panel.current?.focus()
    api.photos().then(setPhotos, e => setProblem((e as Error).message))
  }, [])
  return (
    <div className="card panel" role="dialog" aria-label={tr('Photo and highlight')} tabIndex={-1} ref={panel}>
      <header><h2>{tr('Photo behind this screen')}</h2><button className="quiet" onClick={onClose}>{tr('Close')}</button></header>
      {photos?.length === 0 && <p>{tr('Put your own pictures in the photos folder of this project, then open this again. Each screen picks one taken around the same time.')}</p>}
      {photos && photos.length > 0 && (
        <div className="thumbs">
          <button className={now?.chosen ? '' : 'on'} onClick={() => run(api.choosePhoto(screen, null))}>{tr('Pick by date')}</button>
          {photos.map(p => (
            <button key={p.id} className={now?.id === p.id ? 'on' : ''} onClick={() => run(api.choosePhoto(screen, p.id))} aria-label={tr(p.taken ? `Photo from ${day(p.taken)}` : 'Photo without a date')}>
              <img src={`/api/photos/${p.id}?thumb=true`} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      {!y.sample && (
        <form onSubmit={e => { e.preventDefault(); void run(api.chooseHighlight(text)) }}>
          <label htmlFor="hl">{tr('Highlight of the year: part of its name in Garmin, or your own title and its date, like Island trip @ 2026-08-15. Leave empty for the longest one.')}</label>
          <div className="row"><input id="hl" value={text} maxLength={120} onChange={e => setText(e.target.value)} /><button>{tr('Save')}</button></div>
        </form>
      )}
      {problem && <p className="problem" role="alert">{tr(problem)}</p>}
    </div>
  )
}

type Place = { mode: 'story' | 'dash' | 'connect'; screen: string }
/** The address keeps the place, so reload and bookmarks work: #sample/dash/body */
const fromAddress = () => {
  const [data, mode, screen] = location.hash.slice(1).split('/')
  return { sample: data === 'sample', place: mode === 'story' || mode === 'dash' ? ({ mode, screen: screen ?? '' } as Place) : null }
}
const LABELS: Record<string, string> = { overview: 'Overview', map: 'Map', body: 'Body', muscles: 'Muscles', records: 'Records', replay: 'Replay' }

function App() {
  const [lang, setLangState] = useState(startLang)
  const [first] = useState(fromAddress)
  const [status, setStatus] = useState<Status | null>(null)
  const [sample, setSample] = useState(first.sample)
  const [year, setYear] = useState<Year | null>(null)
  const [routes, setRoutes] = useState<Route[] | null>(null)
  const [place, setPlace] = useState<Place | null>(first.place ?? (first.sample ? { mode: 'story', screen: '' } : null))
  const [leaving, setLeaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [asTable, setAsTable] = useState(false)
  const [panel, setPanel] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [detail, setDetail] = useState<number | null>(null)
  const timer = useRef(0)

  const refresh = useCallback(async () => {
    try {
      const s = await api.status()
      setStatus(s)
      setPlace(p => p ?? (s.activities > 0 ? { mode: 'story', screen: '' } : { mode: 'connect', screen: '' }))
    } catch (e) { setProblem((e as Error).message) }
  }, [])
  const load = useCallback(async () => {
    try {
      setYear(await api.year(sample, lang))
      setProblem(null)
      api.routes(sample).then(setRoutes, () => setRoutes([]))
    } catch (e) { setProblem((e as Error).message) }
  }, [sample, lang])
  useEffect(() => { void refresh() }, [refresh])
  const busy = status?.sync.state === 'running' || status?.sync.state === 'waiting'
  useEffect(() => {
    if (!busy) return
    const t = setInterval(() => void refresh(), 800)
    return () => clearInterval(t)
  }, [busy, refresh])
  useEffect(() => { if (!busy) { forgetTracks(); void load() } }, [busy, load]) // also when a sync ends

  const move = useCallback((next: Place) => {
    clearTimeout(timer.current)
    setPanel(false); setDetail(null); setSharing(false); setLeaving(true)
    timer.current = window.setTimeout(() => { setPlace(next); setLeaving(false); window.scrollTo(0, 0) }, calm() ? 0 : 280)
  }, [])

  const mode = place?.mode, story = year?.story ?? []
  const step = Math.max(0, story.indexOf(place?.screen ?? ''))
  const dash = year?.totals.count
    ? ['overview', ...year.chapters.map(c => `sport-${c.id}`), ...(year.routes ? ['map'] : []), ...(year.body ? ['body'] : []), ...(year.muscles ? ['muscles'] : []), 'records', 'replay'] : []
  const screen = mode === 'story' ? story[step] : mode === 'dash' ? (dash.includes(place!.screen) ? place!.screen : dash[0]) : 'connect'
  const turn = useCallback((by: number) => {
    const next = step + by
    if (next >= 0 && next < story.length) move({ mode: 'story', screen: story[next] })
  }, [step, story, move])
  useEffect(() => {
    if (place) history.replaceState(null, '', place.mode === 'connect' ? location.pathname : `#${sample ? 'sample' : 'mine'}/${place.mode}/${screen ?? place.screen}`)
  }, [place, sample, screen])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setPanel(false); setDetail(null); setSharing(false); return }
      const el = e.target as HTMLElement
      if (mode !== 'story' || panel || sharing || detail !== null || e.ctrlKey || e.metaKey || e.altKey || el.closest?.('input, textarea')) return
      if (e.key === ' ' && el.closest?.('button, a')) return
      const by = ['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key) ? -1 : 0
      if (by) { e.preventDefault(); turn(by) }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [mode, panel, sharing, detail, turn])
  const click = (e: MouseEvent) => {
    if (mode !== 'story' || (e.target as HTMLElement).closest('button, a, input, .map, table, .plot, .donut, .figures')) return
    if (window.getSelection()?.toString()) return
    turn(e.clientX < window.innerWidth * 0.25 ? -1 : 1)
  }

  const start = (useSample: boolean) => {
    if (useSample !== sample) { setYear(null); setRoutes(null); forgetTracks() }
    setSample(useSample)
    move({ mode: 'story', screen: '' })
  }
  const go = (id: string) => move({ mode: 'dash', screen: id })
  const other = lang === 'en' ? 'sl' : 'en', otherName = other === 'sl' ? 'Slovenščina' : 'English'
  const swap = () => { setLang(other); setLangState(other) }
  const ctx = year && { y: year, routes, open: setDetail, go }
  const back = screen === 'map' ? 'routes' : screen ?? 'connect'

  return (
    <AsTable.Provider value={asTable}>
      <Backdrop screen={back} photo={mode === 'connect' ? undefined : year?.photos[back]} />
      {mode === 'connect' && status && <div className={leaving ? 'page leaving' : 'page'}><Connect status={status} refresh={refresh} onSample={() => start(true)} onOpen={() => start(false)} /></div>}
      {mode !== 'connect' && ctx && screen && (
        <main key={`${mode}${screen}${sample}${lang}`} className={`page screen ${mode} ${leaving ? 'leaving' : ''}`} onClick={click}>
          <Head y={ctx.y} screen={screen} />
          {screen === 'replay' ? <Replay {...ctx} /> : <Screen {...ctx} id={screen} full={mode === 'dash'} />}
          {mode === 'dash' && <p className="credit">{sample ? tr('Sample data, not a real year. ') : ''}{tr('Data from Garmin, stored on this computer. ')}{tr(ctx.y.photos[back] ? 'Photo: your own. ' : 'Landscape: painted by this app. ')}{tr('Maps © OpenStreetMap contributors.')}</p>}
        </main>
      )}
      {mode === 'story' && year && screen && (
        <div className="steps" role="group" aria-label={tr(`Part ${step + 1} of ${story.length}`)}>
          {sample && <span className="pill sample"><i />{tr('Sample data')}</span>}
          <div>{story.map((s, i) => <button key={s} aria-label={tr(`Part ${i + 1}`)} className={i === step ? 'now' : i < step ? 'past' : ''} onClick={() => move({ mode: 'story', screen: s })} />)}</div>
          <code>{step + 1}/{story.length}</code>
        </div>
      )}
      {mode === 'dash' && sample && <div className="steps"><span className="pill sample"><i />{tr('Sample data')}</span></div>}
      {mode && mode !== 'connect' && year && !story.length && <main className="page screen"><section className="card alone"><h2>{tr('Nothing here yet')}</h2><p>{tr(`There are no activities from ${year.year} on this computer.`)}</p><div className="row"><button onClick={() => move({ mode: 'connect', screen: '' })}>{tr('Garmin connection')}</button></div></section></main>}
      {problem && <p className="problem floating" role="alert">{tr(problem)}</p>}
      {panel && year && screen && mode !== 'connect' && <PhotoPanel y={year} screen={back} highlight={status?.highlight ?? ''} onClose={() => setPanel(false)} onChange={async () => { await refresh(); await load() }} />}
      {sharing && year && mode === 'story' && screen && <ShareDialog y={year} screen={screen} onClose={() => setSharing(false)} />}
      {detail !== null && year && <ActivityPanel id={detail} y={year} onClose={() => setDetail(null)} />}

      {!(year && dash.length > 0) && <div className="steps"><button className="quiet" lang={other} onClick={swap}>{otherName}</button></div>}
      {year && dash.length > 0 && (
        <nav className="dock" aria-label="Screens">
          <button className={`logo ${mode === 'story' ? 'on' : ''}`} aria-label={tr('Story')} onClick={() => move({ mode: 'story', screen: story[0] })}>GW<span>{tr('Story')}</span></button>
          {dash.map(d => <DockButton key={d} icon={d} label={d.startsWith('sport-') ? titleOf(year, d.slice(6)) : LABELS[d]} on={mode === 'dash' && screen === d} onClick={() => go(d)} />)}
          <i className="gap" />
          {mode === 'story' && <DockButton icon="share" label="Share this card" on={sharing} onClick={() => setSharing(true)} />}
          {mode !== 'connect' && <DockButton icon="table" label="Show as tables" on={asTable} onClick={() => setAsTable(t => !t)} />}
          {mode !== 'connect' && <DockButton icon="photo" label="Photo and highlight" on={panel} onClick={() => setPanel(p => !p)} />}
          <button className="lang" lang={other} aria-label={otherName} onClick={swap}>{other.toUpperCase()}<span>{otherName}</span></button>
          <DockButton icon="connect" label="Garmin connection" on={mode === 'connect'} onClick={() => move({ mode: 'connect', screen: '' })} />
        </nav>
      )}
    </AsTable.Provider>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
