import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, WebMOutputFormat, getFirstEncodableVideoCodec } from 'mediabunny'
import { useEffect, useRef, useState } from 'react'
import { MONTHS, api, colorOf, day, n0, type Year } from './api'
import { tr, trUnit } from './i18n'
import { paintScene } from './scene'
import { busiest, fit, mx, my, tilesFor } from './TileMap'

const W = 1080, H = 1920, FPS = 30, PLAY_S = 13.5, HOLD_S = 2.5
const FONT = '"Geist Variable", system-ui, sans-serif', MONO = '"Geist Mono Variable", monospace'
const MAP = { x: 56, y: 430, w: W - 112, h: 900 }, STRIP = { x: 56, y: 1610, w: W - 112, h: 170 }, SUMS = { x: 56, y: 1358, w: W - 112, h: 224 }

const image = (src: string) => new Promise<HTMLImageElement | null>(done => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = src })
const canvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')!] as const }

/** Everything that stays the same is painted once; each frame only adds what the day brought. */
export async function yearPainter(y: Year, withMap: boolean) {
  await Promise.all([document.fonts.load(`500 60px ${FONT}`), document.fonts.load(`300 90px ${FONT}`), document.fonts.load(`500 26px ${MONO}`)])
  const all = await api.routes(y.sample, true) // starts and finishes are cut off by the backend
  const near = new Set(busiest(all).map(r => r.id))
  const routes = all.filter(r => near.has(r.id)).map(r => ({ ...r, color: colorOf(r.group), xy: r.points.map(([la, lo]) => [mx(lo), my(la)] as [number, number]) }))
  const jan1 = Date.UTC(y.year, 0, 1), index = (iso: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - jan1) / 86_400_000)
  const first = index(y.since), last = y.replay.count.length - 1

  const [base, b] = canvas()
  const photo = y.photos.replay, img = photo && await image(`/api/photos/${photo.id}`)
  if (img) { const k = Math.max(W / img.width, H / img.height); b.filter = `brightness(${1 - 0.45 * photo.brightness})`; b.drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k); b.filter = 'none' }
  else paintScene(b, W, H, 'replay')
  const [soft, s] = canvas()
  s.filter = 'blur(38px)'; s.drawImage(base, -40, -40, W + 80, H + 80)
  const panel = (r: { x: number; y: number; w: number; h: number }) => {
    b.save(); b.beginPath(); b.roundRect(r.x, r.y, r.w, r.h, 40); b.clip(); b.drawImage(soft, 0, 0); b.fillStyle = 'rgba(40,44,56,.52)'; b.fillRect(r.x, r.y, r.w, r.h); b.restore()
    b.strokeStyle = 'rgba(255,255,255,.26)'; b.lineWidth = 2; b.beginPath(); b.roundRect(r.x, r.y, r.w, r.h, 40); b.stroke()
  }
  const say = (c: CanvasRenderingContext2D, t: string, x: number, top: number, font: string, color = '#fff', align: CanvasTextAlign = 'left') => { c.font = font; c.fillStyle = color; c.textAlign = align; c.fillText(t, x, top) }
  panel(MAP); panel(SUMS); panel(STRIP)

  const view = routes.length ? fit(routes, MAP.w, MAP.h, 70) : null
  const at = (p: [number, number]): [number, number] => { const k = 256 * 2 ** view!.zoom; return [(p[0] - view!.x) * k + MAP.x + MAP.w / 2, (p[1] - view!.y) * k + MAP.y + MAP.h / 2] }
  if (view && withMap) {
    const { z, size, tiles, left, top } = tilesFor(view, MAP.w, MAP.h)
    const got = await Promise.all(tiles.map(([x, yy]) => image(`/api/tile/${z}/${x}/${yy}`)))
    if (got.some(Boolean)) {
      b.save(); b.beginPath(); b.roundRect(MAP.x, MAP.y, MAP.w, MAP.h, 40); b.clip()
      b.filter = 'grayscale(1) invert(1) contrast(1.2) brightness(.9)'; b.globalAlpha = 0.42; b.globalCompositeOperation = 'luminosity'
      got.forEach((t, i) => { if (t) b.drawImage(t, MAP.x + (tiles[i][0] - left) * size, MAP.y + (tiles[i][1] - top) * size, size + 0.6, size + 0.6) })
      b.restore()
      say(b, tr('© OpenStreetMap contributors'), MAP.x + MAP.w - 24, MAP.y + MAP.h - 22, `500 20px ${FONT}`, 'rgba(255,255,255,.8)', 'right')
    }
  }
  say(b, `Garmin Wrapped ${y.year}`, 56, 150, `500 34px ${FONT}`, 'rgba(255,255,255,.88)')
  say(b, y.sample ? tr('Sample data, not a real year') : 'Garmin GPS', 56, H - 72, `500 26px ${FONT}`, 'rgba(255,255,255,.78)')
  // months under the calendar strip
  const span = Math.max(1, last - first + 1), slot = (STRIP.w - 64) / span
  for (let m = 0; m < 12; m++) { const d = Math.round((Date.UTC(y.year, m, 1) - jan1) / 86_400_000); if (d >= first && d <= last) say(b, MONTHS[m], STRIP.x + 32 + (d - first) * slot, STRIP.y + STRIP.h - 24, `500 22px ${MONO}`, 'rgba(255,255,255,.8)') }

  const [done, d] = canvas() // routes and days that are already in the past
  const most = Math.max(...Object.values(y.calendar).map(c => c.minutes), 1)
  const bar = (c: CanvasRenderingContext2D, i: number, alpha: number) => {
    const iso = new Date(jan1 + i * 86_400_000).toISOString().slice(0, 10), what = y.calendar[iso]
    if (!what) return
    const h = 12 + 78 * Math.min(1, what.minutes / most) ** 0.6
    c.globalAlpha = alpha; c.fillStyle = colorOf(what.group); c.beginPath(); c.roundRect(STRIP.x + 32 + (i - first) * slot, STRIP.y + STRIP.h - 58 - h, Math.max(2, slot - 1), h, Math.min(3, slot / 3)); c.fill(); c.globalAlpha = 1
  }
  const draw = (c: CanvasRenderingContext2D, r: (typeof routes)[number], part: number, fresh: boolean) => {
    if (!view) return
    const n = Math.max(2, Math.ceil(r.xy.length * part))
    c.save(); c.beginPath(); c.roundRect(MAP.x, MAP.y, MAP.w, MAP.h, 40); c.clip()
    c.lineJoin = c.lineCap = 'round'; c.beginPath()
    for (let k = 0; k < n; k++) { const [px, py] = at(r.xy[k]); if (k) c.lineTo(px, py); else c.moveTo(px, py) }
    c.strokeStyle = r.color; c.globalAlpha = 0.22; c.lineWidth = 10; c.stroke()
    c.strokeStyle = fresh ? '#fff' : r.color; c.globalAlpha = 0.95; c.lineWidth = fresh ? 5 : 3.2; c.stroke(); c.restore()
  }
  let settledRoute = 0, settledDay = first
  const DAYS_FRESH = Math.max(1.5, span / 60) // how long a new route stays white

  return {
    frames: Math.round((PLAY_S + HOLD_S) * FPS),
    /** Frames must be asked for in order. */
    paint(ctx: CanvasRenderingContext2D, frame: number) {
      const pos = first + Math.min(1, frame / (PLAY_S * FPS)) * (last - first + (frame >= PLAY_S * FPS ? DAYS_FRESH + 1 : 0)), today = Math.min(last, Math.floor(pos))
      while (settledRoute < routes.length && index(routes[settledRoute].date) + DAYS_FRESH < pos) draw(d, routes[settledRoute++], 1, false)
      while (settledDay <= last && settledDay < pos) bar(d, settledDay++, 0.95)
      ctx.drawImage(base, 0, 0); ctx.drawImage(done, 0, 0)
      for (let i = settledRoute; i < routes.length && index(routes[i].date) <= pos; i++) draw(ctx, routes[i], Math.min(1, (pos - index(routes[i].date)) / (DAYS_FRESH * 0.6)), true)
      const iso = new Date(jan1 + today * 86_400_000).toISOString().slice(0, 10)
      ctx.letterSpacing = '-3px'; say(ctx, day(iso), 52, 290, `500 104px ${FONT}`); ctx.letterSpacing = '0px'
      const r = y.replay, n = r.count[today]
      say(ctx, `${n0(n)} ${trUnit('activities', n)}`, 56, 360, `500 40px ${FONT}`, '#a3b3ff')
      const sums: [string, string][] = [[n0(r.duration_s[today] / 3600), trUnit('hours', Math.round(r.duration_s[today] / 3600))!], [n0(r.distance_m[today] / 1000), 'km'], [n0(r.gain_m[today]), tr('m up')]]
      sums.forEach(([v, u], i) => {
        const x = SUMS.x + 40 + i * ((SUMS.w - 60) / 3)
        ctx.letterSpacing = '-3px'; say(ctx, v, x, SUMS.y + 122, `300 88px ${FONT}`); ctx.letterSpacing = '0px'; say(ctx, u, x + 3, SUMS.y + 176, `500 30px ${FONT}`, 'rgba(255,255,255,.84)')
      })
      ctx.fillStyle = '#fff'; ctx.fillRect(STRIP.x + 32 + (Math.min(pos, last + 1) - first) * slot, STRIP.y + 24, 2.5, STRIP.h - 78)
    },
  }
}

/** Draws every frame and packs it into a file, faster or slower than real time, whatever the computer manages. */
export async function makeVideo(y: Year, withMap: boolean, onProgress: (part: number) => void, stop: AbortSignal): Promise<Blob> {
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser can’t make videos. Try Chrome or Edge.')
  const size = { width: W, height: H }
  const h264 = await getFirstEncodableVideoCodec(['avc'], size), other = h264 ? null : await getFirstEncodableVideoCodec(['vp9', 'vp8', 'av1'], size)
  const codec = h264 ?? other
  if (!codec) throw new Error('This browser can’t make videos. Try Chrome or Edge.')
  const painter = await yearPainter(y, withMap)
  const [c, ctx] = canvas()
  const target = new BufferTarget()
  const output = new Output({ format: h264 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target })
  const source = new CanvasSource(c, { codec, bitrate: 9_000_000, keyFrameInterval: 2 })
  output.addVideoTrack(source, { frameRate: FPS })
  await output.start()
  for (let i = 0; i < painter.frames; i++) {
    if (stop.aborted) { await output.cancel(); throw new DOMException('stopped', 'AbortError') }
    painter.paint(ctx, i)
    await source.add(i / FPS, 1 / FPS)
    if (i % 6 === 0) { onProgress(i / painter.frames); await new Promise(ok => setTimeout(ok)) }
  }
  await output.finalize()
  return new Blob([target.buffer!], { type: h264 ? 'video/mp4' : 'video/webm' })
}

export function VideoDialog({ y, onClose }: { y: Year; onClose: () => void }) {
  const [withMap, setWithMap] = useState(true)
  const [part, setPart] = useState<number | null>(null)
  const [file, setFile] = useState<{ url: string; type: string } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const job = useRef<AbortController | null>(null), box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.focus(); return () => job.current?.abort() }, [])
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url) }, [file])
  const make = async () => {
    const mine = new AbortController()
    job.current = mine
    setProblem(null); setFile(null); setPart(0)
    try {
      const blob = await makeVideo(y, withMap, setPart, mine.signal)
      setFile({ url: URL.createObjectURL(blob), type: blob.type })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setProblem((e as Error).message.startsWith('This browser') ? (e as Error).message : 'The video could not be made.')
    }
    if (job.current === mine) setPart(null)
  }
  return (
    <div className="veil" onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) onClose() }}>
      <div className="card share" role="dialog" aria-label={tr('Your year as a video')} tabIndex={-1} ref={box}>
        <header><h2>{tr('Your year as a video')}</h2><button className="quiet" onClick={onClose}>{tr('Close')}</button></header>
        <div className="share-body">
          <div className="phone">{file ? <video src={file.url} controls autoPlay muted loop playsInline aria-label={tr('Preview of the video')} />
            : part !== null ? <p>{tr(`Making the video, ${Math.round(part * 100)}%`)}</p>
              : <svg viewBox="0 0 24 24" className="phone-icon" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M10 8.5v7l5.500-3.500z" /></svg>}</div>
          <div className="share-side">
            <p>{tr('A 16 second clip for stories and chats, made on this computer. Nothing is uploaded.')}</p>
            <p>{tr('The first and last 500 m of every route are left out, so your front door is not in it.')}</p>
            <label className="check"><input type="checkbox" checked={withMap} disabled={part !== null} onChange={e => { setWithMap(e.target.checked); setFile(null) }} />{tr('Show the map behind the routes')}</label>
            {problem && <p className="problem" role="alert">{tr(problem)}</p>}
            {part !== null ? <><div className="progress wide"><div className="track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)}><i style={{ width: `${Math.max(2, part * 100)}%` }} /></div></div>
              <button className="quiet" onClick={() => { job.current?.abort(); setPart(null) }}>{tr('Cancel')}</button></>
              : <div className="row">{file && <a className="button main" href={file.url} download={`garmin-wrapped-${y.year}-replay${y.sample ? '-sample' : ''}.${file.type.endsWith('mp4') ? 'mp4' : 'webm'}`}>{tr('Save video')}</a>}
                <button className={file ? '' : 'main'} onClick={() => void make()}>{tr(file ? 'Make it again' : 'Make the video')}</button></div>}
          </div>
        </div>
      </div>
    </div>
  )
}
