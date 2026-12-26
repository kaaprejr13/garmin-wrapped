import { createContext, useContext, useId, useMemo, type ReactNode } from 'react'
import { MONTHS, n0, n1 } from './api'
import { useActive, useCountUp, useSize } from './hooks'
import { tr, trUnit } from './i18n'

/** When on, every chart shows its numbers as a table instead. */
export const AsTable = createContext(false)

export function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="scroll" tabIndex={0}>
      <table>
        <thead><tr>{head.map((h, i) => <th key={i} scope="col">{tr(h)}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{typeof c === 'string' ? tr(c) : c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

export function Card({ title, pill, dot, foot, area, children, action }: {
  title: string; pill?: string; dot?: string; foot?: string; area?: string; children: ReactNode; action?: { label: string; run: () => void }
}) {
  return (
    <section className="card" style={area ? { gridArea: area } : undefined}>
      <header><h2>{tr(title)}</h2>{pill && <span className="pill">{dot && <i style={{ background: dot }} />}{tr(pill)}</span>}{action && <button className="quiet" onClick={action.run}>{tr(action.label)}</button>}</header>
      {children}
      {foot && <p className="foot">{tr(foot)}</p>}
    </section>
  )
}

/** A detail that is left out when there is nothing to say */
export type Detail = string | 0 | false | null | undefined

/** The card's main number: thin and large, unit small beside it, details below split by slashes. */
export function Big({ value, unit, format = n0, text, sub }: {
  value?: number; unit?: string; format?: (v: number) => string; text?: string; sub?: Detail[] | string
}) {
  const shown = useCountUp(value ?? 0, 200)
  const full = text ?? format(value ?? 0)
  const word = trUnit(unit, value !== undefined ? Number(format(value).replace(/[.,\s](?=\d{3})/g, '').replace(',', '.')) : text ? Number(text) : undefined)
  return (
    <>
      <p className="big" aria-label={`${full} ${word ?? ''}`}><span aria-hidden>{text ?? format(shown)}{word && <small>{word}</small>}</span></p>
      {sub && <p className="sub">{typeof sub === 'string' ? tr(sub) : <Slashed parts={sub} />}</p>}
    </>
  )
}

export function Slashed({ parts }: { parts: Detail[] }) {
  return <>{parts.filter(Boolean).map((p, i) => <span key={i}>{i > 0 && <i className="slash">/</i>}{tr(p || '')}</span>)}</>
}

export type RowItem = { title: string; sub?: string; value?: string; dot?: string; onClick?: () => void }
export function Rows({ items }: { items: RowItem[] }) {
  return (
    <ul className="rows">
      {items.map((r, i) => {
        const inner = <>
          <i className="dot" style={{ background: r.dot ?? '#7ee787' }} />
          <span><b>{tr(r.title)}</b>{r.sub && <small>{tr(r.sub)}</small>}</span>
          {r.value && <code>{tr(r.value)}</code>}
        </>
        return <li key={i} style={{ animationDelay: `${250 + i * 45}ms` }}>{r.onClick ? <button onClick={r.onClick}>{inner}</button> : <div>{inner}</div>}</li>
      })}
    </ul>
  )
}

export function Tip({ x, w, y = 0, value, label }: { x: number; w: number; y?: number; value: string; label: string }) {
  const side = x > w - 80 ? 'end' : x < 80 ? 'start' : ''
  return <div className={`tip ${side}`} style={{ left: x, top: y }} role="status"><strong>{tr(value)}</strong><span>{tr(label)}</span></div>
}

export type Block = { label: string; value: number; tip: string }
/** Wide translucent blocks. Only a few axis labels, in monospace. */
export function Blocks({ items, color, hot, marks, onPick }: {
  items: Block[]; color: string; hot?: number; marks?: number[]; onPick?: (i: number) => void
}) {
  const { ref, w, h } = useSize<HTMLDivElement>()
  const { active, setActive, keys } = useActive(items.length)
  if (useContext(AsTable)) return <Table head={['', 'Value']} rows={items.map(b => [b.label, b.tip])} />
  const max = Math.max(...items.map(b => b.value), 1e-9)
  const plot = Math.max(0, h - 18)
  const gap = items.length > 30 ? 2 : items.length > 16 ? 3 : 5
  const slot = (w + gap) / items.length
  const shown = marks ?? [0, Math.floor(items.length / 2), items.length - 1]
  return (
    <div className="plot" ref={ref}>
      {w > 0 && h > 20 && (
        <svg width={w} height={h} {...keys} role="img" aria-label="Bar chart. Use the arrow keys to read single bars." onPointerLeave={() => setActive(null)}>
          {items.map((b, i) => {
            const bh = b.value > 0 ? Math.max(3, (b.value / max) * (plot - 6)) : 0
            return (
              <g key={i} onPointerEnter={() => setActive(i)} onClick={onPick && (() => onPick(i))} style={onPick && { cursor: 'pointer' }}>
                <rect x={slot * i} y={0} width={slot} height={h} fill="transparent" />
                {bh > 0
                  ? <rect className="block" x={slot * i + 0.5} y={plot - bh + 0.5} width={Math.max(1, slot - gap - 1)} height={Math.max(1, bh - 1)} rx={Math.min(3, slot / 6)}
                      fill={color} stroke={color} fillOpacity={active === i || hot === i ? 1 : 0.7}
                      style={{ transformOrigin: `0 ${plot}px`, animationDelay: `${250 + (i * 500) / items.length}ms` }} />
                  : <rect x={slot * i + 0.5} y={plot - 1.5} width={Math.max(1, slot - gap - 1)} height={1.5} fill="rgba(255,255,255,.28)" />}
              </g>
            )
          })}
          {shown.map(i => items[i] && (
            <text key={i} className="mono" x={i === items.length - 1 && items.length > 7 ? w : slot * i} y={h - 3} textAnchor={i === items.length - 1 && items.length > 7 ? 'end' : 'start'}>{items[i].label}</text>
          ))}
        </svg>
      )}
      {active !== null && <Tip x={slot * (active + 0.5)} w={w} y={Math.max(-34, plot - (items[active].value / max) * (plot - 6) - 50)} value={items[active].tip} label={items[active].label} />}
    </div>
  )
}

export const monthBlocks = (values: number[], tip: (v: number) => string): Block[] =>
  values.map((v, i) => ({ label: MONTHS[i], value: v, tip: v > 0 ? tip(v) : 'nothing logged' }))

export type Series = { name: string; color: string; points: { x: number; y: number; label: string }[]; format: (v: number) => string }
/** Thin lines on hairlines. x runs from 0 to 1. */
export function Line({ series, from, marks, area }: { series: Series[]; from?: number; marks: string[]; area?: boolean }) {
  const { ref, w, h } = useSize<HTMLDivElement>()
  const main = series[0]
  const { active, setActive, keys } = useActive(main.points.length)
  const asTable = useContext(AsTable)
  const all = series.flatMap(s => s.points.map(p => p.y))
  const lo = from ?? Math.min(...all), hi = Math.max(...all)
  const [pl, pb, pt] = [34, 18, 6]
  const X = (x: number) => pl + x * (w - pl - 4), Y = (y: number) => h - pb - 4 - ((y - lo) / (hi - lo || 1)) * (h - pb - pt - 8)
  const paths = useMemo(() => (w ? series.map(s => s.points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('')) : []), [series, w, h]) // eslint-disable-line
  if (asTable) return <Table head={['', ...series.map(s => s.name)]} rows={main.points.map((p, i) => [p.label, ...series.map(s => (s.points[i] ? s.format(s.points[i].y) : ''))])} />
  const at = active === null ? null : main.points[active]
  return (
    <div className="plot" ref={ref}>
      {w > 0 && h > 30 && (
        <svg width={w} height={h} {...keys} role="img" aria-label={`${main.name}. Use the arrow keys to read single points.`}
          onPointerMove={e => {
            const x = (e.clientX - e.currentTarget.getBoundingClientRect().left - pl) / (w - pl - 4)
            setActive(main.points.reduce((b, p, i) => (Math.abs(p.x - x) < Math.abs(main.points[b].x - x) ? i : b), 0))
          }} onPointerLeave={() => setActive(null)}>
          {[lo, (lo + hi) / 2, hi].map((v, i) => (
            <g key={i}><line className="hair" x1={pl} x2={w} y1={Y(v)} y2={Y(v)} /><text className="mono" x={pl - 7} y={Y(v) + 3.5} textAnchor="end">{hi - lo < 4 && hi < 100 ? n1(v) : hi >= 10_000 ? `${n0(v / 1000)}k` : n0(v)}</text></g>
          ))}
          {marks.map((m, i) => <text key={i} className="mono" x={X(marks.length > 1 ? i / (marks.length - 1) : 0)} y={h - 3} textAnchor={i === 0 ? 'start' : i === marks.length - 1 ? 'end' : 'middle'}>{m}</text>)}
          {area && paths[0] && <path d={`${paths[0]}V${Y(lo)}H${X(main.points[0].x)}Z`} fill={main.color} opacity={0.16} />}
          {paths.map((d, i) => <path key={i} className="line draw" d={d} pathLength={1} stroke={series[i].color} />)}
          {at && <><line className="cross" x1={X(at.x)} x2={X(at.x)} y1={pt} y2={h - pb} />{series.map((s, i) => s.points[active!] && <circle key={i} className="mark" cx={X(at.x)} cy={Y(s.points[active!].y)} r={4} fill={s.color} />)}</>}
        </svg>
      )}
      {at && <Tip x={X(at.x)} w={w} y={Math.max(-30, Y(at.y) - 58)} value={main.format(at.y)} label={at.label} />}
    </div>
  )
}

export function Ring({ value, max = 100, label, color = '#9be22b' }: { value: number; max?: number; label: string; color?: string }) {
  const shown = useCountUp(value, 200)
  const r = 44, c = 2 * Math.PI * r
  return (
    <div className="ring" role="img" aria-label={`${n0(value)} ${tr(label)}`}>
      <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r={r} className="ring-rest" /><circle cx="50" cy="50" r={r} className="ring-part sweep" stroke={color}
        strokeDasharray={`${(value / max) * c} ${c}`} style={{ '--c': c } as React.CSSProperties} transform="rotate(-90 50 50)" /></svg>
      <p><b>{n0(shown)}</b><small>{tr(label)}</small></p>
    </div>
  )
}

export type Part = { name: string; value: number; color: string; text: string; onClick?: () => void }
export function Donut({ parts }: { parts: Part[] }) {
  const { active, setActive, keys } = useActive(parts.length)
  if (useContext(AsTable)) return <Table head={['', '']} rows={parts.map(p => [p.name, p.text])} />
  const sum = parts.reduce((s, p) => s + p.value, 0) || 1
  const r = 42, c = 2 * Math.PI * r
  let used = 0
  return (
    <div className="donut">
      <svg viewBox="0 0 100 100" {...keys} role="img" aria-label={parts.map(p => `${tr(p.name)} ${p.text}`).join(', ')} onPointerLeave={() => setActive(null)}>
        {parts.map((p, i) => {
          const len = (p.value / sum) * c, from = used
          used += len
          return <circle key={p.name} className="ring-part fade" cx="50" cy="50" r={r} stroke={p.color} opacity={active === null || active === i ? 1 : 0.35} transform="rotate(-90 50 50)"
            style={{ animationDelay: `${250 + i * 90}ms` }} strokeDasharray={`${Math.max(0.6, len - (parts.length > 1 ? 1.4 : 0))} ${c}`} strokeDashoffset={-from} onPointerEnter={() => setActive(i)} />
        })}
        {active !== null && <text x="50" y="54" textAnchor="middle" className="donut-mid">{Math.round((parts[active].value / sum) * 100)}%</text>}
      </svg>
      <ul className="legend">
        {parts.map((p, i) => <li key={p.name} className={active === null || active === i ? '' : 'dim'} onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)}>
          <i className="dot" style={{ background: p.color }} /><span>{tr(p.name)}</span><code>{p.text}</code></li>)}
      </ul>
    </div>
  )
}

/** Thin rounded bars, one per row, with an optional marker. */
export function HBars({ rows }: { rows: { label: string; value: number; max: number; color: string; text: string; mark?: number; strong?: boolean }[] }) {
  if (useContext(AsTable)) return <Table head={['', '']} rows={rows.map(r => [r.label, r.text])} />
  return (
    <div className="hbars">
      {rows.map((r, i) => (
        <div key={r.label} className={r.strong === false ? 'dim' : ''}>
          <span>{tr(r.label)}</span>
          <div className="hbar"><i style={{ width: `${Math.min(100, (r.value / r.max) * 100)}%`, background: r.color, animationDelay: `${250 + i * 70}ms` }} />{r.mark !== undefined && <u style={{ left: `${(r.mark / r.max) * 100}%` }} />}</div>
          <code>{tr(r.text)}</code>
        </div>
      ))}
    </div>
  )
}

/** One mountain per Triglav climbed; the last one is filled as far as it goes. */
export function Peaks({ count, color }: { count: number; color: string }) {
  const { ref, w, h } = useSize<HTMLDivElement>()
  const id = useId()
  const each = count <= 20 ? 1 : count <= 100 ? 5 : 25
  const units = count / each, shown = Math.ceil(units)
  const rows = shown > 9 && h > 60 ? 2 : 1, perRow = Math.ceil(shown / rows)
  const size = Math.min((w / perRow) * 1.6, (h / rows - 3) * 1.66, 120)
  const step = perRow > 1 ? Math.min((w - size) / (perRow - 1), size * 0.95) : 0
  const shape = 'M0 60 L22 28 L29 35 L45 6 L52 18 L58 14 L72 36 L77 32 L100 60 Z'
  return (
    <div className="plot" ref={ref} title={each > 1 ? tr(`One mountain stands for ${each} Triglavs`) : undefined}>
      {w > 0 && h > 14 && size > 0 && (
        <svg width={w} height={h} role="img" aria-label={`${n1(count)} times the height of Triglav`}>
          {Array.from({ length: shown }, (_, i) => {
            const row = Math.floor(i / perRow), part = Math.min(1, units - i)
            return (
              <g key={i} transform={`translate(${(i % perRow) * step} ${h - (rows - 1 - row) * Math.min(h / rows, size * 0.7) - size * 0.6 - 1}) scale(${size / 100})`}>
                <g className="appear" style={{ animationDelay: `${300 + i * 50}ms` }}>
                  <path d={shape} fill="rgba(255,255,255,.16)" />
                  <clipPath id={`${id}${i}`}><rect width={100} y={60 - 54 * part} height={54 * part + 1} /></clipPath>
                  <path d={shape} fill={color} fillOpacity={0.75} stroke={color} strokeWidth={1.4} clipPath={`url(#${id}${i})`} />
                  {part >= 1 && <path d="M45 6 L52 18 L46 21 L42 17 L37 20 Z" fill="#fff" opacity={0.92} />}
                </g>
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}
