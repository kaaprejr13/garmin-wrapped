import { tr } from './i18n'

/** Own drawing of a body, front and back. Each shape is the right half and is mirrored for the left. */
export const BASE = [
  'M100 58 L109 58 C116 64 130 66 141 72 C150 78 150 96 146 108 L138 132 C133 150 130 166 130 178 C131 194 138 206 140 222 L140 238 L100 246 Z',
  'M140 72 C154 76 159 92 159 108 C161 130 167 150 171 172 C174 190 178 206 179 216 C183 226 182 238 177 245 C172 250 168 246 167 238 L163 218 C159 196 153 176 150 158 C146 140 142 124 141 108 Z',
  'M100 236 L140 222 C145 250 143 290 137 322 C135 332 137 344 138 356 C139 380 133 404 130 424 L131 436 C139 442 145 446 143 451 L116 451 C113 444 115 436 115 428 C113 404 109 380 110 356 C110 344 111 334 110 324 C106 296 102 268 100 248 Z',
]
const SHOULDER = 'M137 71 C150 71 158 84 157 101 C151 104 145 99 142 91 C139 85 136 78 137 71 Z'
const UPPER_ARM = 'M145 106 C151 104 157 109 158 117 C161 129 161 139 159 146 C154 148 150 143 148 135 C145 125 143 113 145 106 Z'
const FOREARM = 'M151 152 C157 150 162 152 165 162 C169 178 172 194 173 208 C169 213 166 211 164 203 C159 185 153 169 151 152 Z'
const CALF = 'M113 340 C120 333 131 335 135 344 C138 364 133 390 127 409 C122 411 117 405 115 392 C111 374 110 354 113 340 Z'
export const FRONT: Record<string, string> = {
  chest: 'M102 75 C112 70 126 70 134 76 C140 86 140 98 134 104 C124 110 110 109 102 103 Z',
  shoulders: SHOULDER, biceps: UPPER_ARM, forearms: FOREARM,
  abs: 'M101 113 C108 111 114 112 117 117 L117 170 C115 187 108 200 101 207 Z',
  obliques: 'M121 115 C128 112 134 112 137 114 C134 132 129 150 128 172 C126 182 123 188 120 191 L120 120 Z',
  quads: 'M104 250 C112 236 130 230 138 232 C143 256 140 290 133 315 C126 323 116 321 112 311 C106 290 102 268 104 250 Z',
  calves: CALF,
}
export const BACK: Record<string, string> = {
  traps: 'M100 52 C104 60 110 64 126 69 C117 75 110 86 107 101 L100 130 Z',
  shoulders: SHOULDER, triceps: UPPER_ARM, forearms: FOREARM,
  back: 'M110 98 C116 84 127 80 138 90 C143 104 138 130 131 149 C124 159 112 161 104 157 L103 134 Z',
  lower_back: 'M101 164 L113 164 C117 172 118 186 115 199 L101 202 Z',
  glutes: 'M101 209 C112 203 132 203 139 214 C144 230 141 244 133 249 C120 255 106 253 101 245 Z',
  hamstrings: 'M105 260 C114 256 130 256 139 252 C141 276 138 300 132 319 C125 325 116 323 112 313 C106 296 103 278 105 260 Z',
  calves: CALF,
}
const LINES = {
  front: ['M101 131 H117', 'M101 149 H117', 'M101 167 H116', 'M121 238 C126 262 125 290 121 316', 'M124 342 C126 362 124 386 121 404', 'M121 132 L130 126', 'M121 148 L129 142', 'M121 164 L128 158'],
  back: ['M112 108 C118 120 118 138 113 156', 'M121 258 C125 282 124 302 121 318', 'M124 342 C126 362 124 386 121 404', 'M110 72 L104 104'],
}
export const heat = (sets: number) => (sets >= 16 ? '#ff3b5f' : sets >= 8 ? '#ff8a2a' : sets >= 1 ? '#ffc933' : 'rgba(255,255,255,.2)')
export const HEAT_LEGEND: [string, string][] = [['1 to 7 sets', '#ffc933'], ['8 to 15', '#ff8a2a'], ['16 or more', '#ff3b5f'], ['No sets', 'rgba(255,255,255,.35)']]
const MIRROR = 'translate(200 0) scale(-1 1)'

function Side({ shapes, lines, sets, label, onHover }: { shapes: Record<string, string>; lines: string[]; sets: Record<string, number>; label: string; onHover: (m: string | null) => void }) {
  const half = <>
    {BASE.map(d => <path key={d} d={d} className="skin" />)}
    {Object.entries(shapes).map(([m, d], i) => (
      <path key={m} d={d} fill={heat(sets[m] ?? 0)} className={sets[m] ? 'muscle worked' : 'muscle'} style={{ animationDelay: `${400 + i * 90}ms`, color: heat(sets[m] ?? 0) }}
        onPointerEnter={() => onHover(m)} onPointerLeave={() => onHover(null)}><title>{`${tr(m.replace('_', ' ').replace(/^./, c => c.toUpperCase()))}: ${tr(`${sets[m] ?? 0} sets`)}`}</title></path>
    ))}
    {lines.map(d => <path key={d} d={d} className="fibre" />)}
  </>
  return (
    <figure>
      <svg viewBox="12 4 176 452" role="img" aria-label={`${label} of the body, coloured by sets`}>
        <ellipse cx="100" cy="28" rx="15" ry="20" className="skin" /><path d="M92 44 H108 V60 H92 Z" className="skin" />
        <g>{half}</g><g transform={MIRROR}>{half}</g>
      </svg>
      <figcaption>{tr(label === 'Back' ? 'From behind' : label)}</figcaption>
    </figure>
  )
}

export function BodyFigure({ sets, onHover }: { sets: Record<string, number>; onHover: (m: string | null) => void }) {
  return (
    <div className="figures">
      <Side shapes={FRONT} lines={LINES.front} sets={sets} label="Front" onHover={onHover} />
      <Side shapes={BACK} lines={LINES.back} sets={sets} label="Back" onHover={onHover} />
    </div>
  )
}

/** The same figure for the share image */
export function paintBody(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, sets: Record<string, number>, back: boolean) {
  const shapes = back ? BACK : FRONT
  for (const flip of [false, true]) {
    ctx.save()
    ctx.translate(x, y); ctx.scale(scale, scale)
    if (flip) { ctx.translate(200, 0); ctx.scale(-1, 1) }
    ctx.fillStyle = 'rgba(255,255,255,.3)'
    BASE.forEach(d => ctx.fill(new Path2D(d)))
    if (!flip) { ctx.beginPath(); ctx.ellipse(100, 28, 15, 20, 0, 0, 7); ctx.fill(); ctx.fillRect(92, 46, 16, 14) }
    Object.entries(shapes).forEach(([m, d]) => {
      ctx.fillStyle = heat(sets[m] ?? 0); ctx.fill(new Path2D(d))
      ctx.strokeStyle = 'rgba(20,24,34,.4)'; ctx.lineWidth = 0.9; ctx.stroke(new Path2D(d))
    })
    ctx.restore()
  }
}
