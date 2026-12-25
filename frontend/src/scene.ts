/** Painted landscapes: the background when no photo of yours fits a screen. */
type Palette = { sky: string[]; glow: string; far: string; near: string; water: string; sun: number; rough: number }

const SCENES: Record<string, Palette> = {
  dusk: { sky: ['#4a66a8', '#7f8fbd', '#b9a9b4', '#e8c27c', '#f0b65e'], glow: '#ffd98a', far: '#5b6f9c', near: '#1c2a4a', water: '#6d6a72', sun: 0.72, rough: 0.5 },
  alpine: { sky: ['#1f5fd0', '#3f82ea', '#6fa4f2', '#a9c6f5', '#e9c9bd'], glow: '#ffd9c2', far: '#7d7f9f', near: '#0f1a36', water: '#2f62b8', sun: 0.5, rough: 1.5 },
  rose: { sky: ['#3a3f86', '#7460a8', '#b878a6', '#ee9f94', '#ffc79a'], glow: '#ffcfa8', far: '#6a5a92', near: '#231d44', water: '#7a5a86', sun: 0.3, rough: 0.6 },
  forest: { sky: ['#5b8fae', '#86afbd', '#b4cbbd', '#e2dcae', '#f2d694'], glow: '#fff0b8', far: '#5d8583', near: '#12302f', water: '#4c7a7c', sun: 0.62, rough: 0.8 },
  clay: { sky: ['#466fa6', '#7ba0c4', '#c0c2bd', '#f0bd8c', '#ee9563'], glow: '#ffd3a0', far: '#83789a', near: '#33263a', water: '#8a6f72', sun: 0.4, rough: 0.4 },
  night: { sky: ['#0d1838', '#1c2f63', '#3a4f8d', '#6a73a8', '#b18d9c'], glow: '#f1b7a3', far: '#35457a', near: '#0a1128', water: '#263869', sun: 0.24, rough: 0.9 },
}
const FOR: Record<string, string> = {
  opening: 'dusk', totals: 'alpine', overview: 'alpine', 'sport-cycling': 'dusk', 'sport-running': 'rose', 'sport-walking': 'forest', 'sport-skiing': 'alpine',
  'sport-tennis': 'clay', 'sport-disc_golf': 'forest', 'sport-strength': 'night', also: 'clay', records: 'rose', routes: 'night', body: 'dusk', muscles: 'dusk',
  months: 'forest', persona: 'rose', closing: 'night', replay: 'night', connect: 'dusk',
}

/** A small repeatable random generator, so a scene always looks the same */
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const mix = (a: string, b: string, t: number) => {
  const p = (c: string, i: number) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16)
  return `rgb(${[0, 1, 2].map(i => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t)).join(',')})`
}

export function paintScene(ctx: CanvasRenderingContext2D, w: number, h: number, screen: string) {
  const name = FOR[screen] ?? 'dusk'
  const s = SCENES[name]
  const rnd = random([...screen].reduce((a, c) => a * 31 + c.charCodeAt(0), 7))
  const shore = h * 0.62
  const sky = ctx.createLinearGradient(0, 0, 0, shore)
  s.sky.forEach((c, i) => sky.addColorStop(i / (s.sky.length - 1), c))
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, shore + 1)
  const sun = ctx.createRadialGradient(w * s.sun, shore * 0.94, 0, w * s.sun, shore * 0.94, w * 0.42)
  sun.addColorStop(0, s.glow + 'dd'); sun.addColorStop(0.35, s.glow + '55'); sun.addColorStop(1, s.glow + '00')
  ctx.fillStyle = sun
  ctx.fillRect(0, 0, w, shore)
  // soft bands of cloud
  ctx.save()
  ctx.filter = `blur(${Math.round(h / 38)}px)`
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = `rgba(255,240,235,${0.05 + rnd() * 0.09})`
    ctx.beginPath()
    ctx.ellipse(rnd() * w, h * (0.05 + rnd() * 0.36), w * (0.12 + rnd() * 0.2), h * (0.012 + rnd() * 0.03), -0.06, 0, 7)
    ctx.fill()
  }
  ctx.restore()
  // ridges, far to near
  const ridge = (level: number, size: number, waves: number[][]) => {
    ctx.beginPath()
    ctx.moveTo(0, shore)
    for (let x = 0; x <= w; x += 3) {
      const u = x / h
      const y = waves.reduce((sum, [f, a, p]) => sum + a * (1 - Math.abs(Math.sin(u * f + p))), 0) / waves.reduce((sum, [, a]) => sum + a, 0)
      ctx.lineTo(x, shore - h * (level + size * y))
    }
    ctx.lineTo(w, shore)
    ctx.closePath()
  }
  const layers = 4
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1)
    const waves = [[2.1 + rnd(), 1, rnd() * 9], [4.7 + rnd() * 2, 0.45 * s.rough, rnd() * 9], [11 + rnd() * 4, 0.2 * s.rough, rnd() * 9], [31, 0.06 * s.rough, rnd() * 9]]
    ridge(0.012 + (1 - t) * 0.03, (0.05 + (1 - t) * 0.17) * (s.rough > 1 ? 1.7 : 1), waves)
    const fill = ctx.createLinearGradient(0, shore - h * 0.3, 0, shore)
    fill.addColorStop(0, mix(s.far, s.near, t * 0.9)); fill.addColorStop(1, mix(s.sky.at(-1)!, s.near, 0.35 + t * 0.6))
    ctx.fillStyle = fill
    ctx.fill()
  }
  // water: the sky upside down, darker, with ripples
  ctx.save()
  ctx.beginPath(); ctx.rect(0, shore, w, h - shore); ctx.clip()
  ctx.translate(0, shore * 2 - h * 0.02); ctx.scale(1, -1)
  ctx.filter = `blur(${Math.max(2, Math.round(h / 180))}px)`
  ctx.drawImage(ctx.canvas, 0, 0, ctx.canvas.width, ctx.canvas.height, 0, 0, w, h)
  ctx.restore()
  const depth = ctx.createLinearGradient(0, shore, 0, h)
  depth.addColorStop(0, s.water + '30'); depth.addColorStop(0.5, s.water + '88'); depth.addColorStop(1, s.near + 'ee')
  ctx.fillStyle = depth
  ctx.fillRect(0, shore, w, h - shore)
  for (let i = 0; i < 2600; i++) {
    const d = rnd() ** 0.7
    const y = shore + 2 + d * (h - shore)
    const len = (6 + rnd() * 46) * (0.3 + d) * (w / 1600)
    ctx.fillStyle = rnd() > 0.5 ? `rgba(255,236,214,${0.03 + rnd() * 0.12})` : `rgba(8,12,26,${0.05 + rnd() * 0.16})`
    ctx.fillRect(rnd() * w - len / 2, y, len, 0.8 + d * 1.8)
  }
}
