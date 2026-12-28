import { useSyncExternalStore, type ReactNode } from 'react'
import { landings, LEVELS, level, progress, type Card } from './core.ts'

const PATHS = {
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  trash: 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5',
  chevron: 'M9 5l7 7-7 7',
  down: 'M5 9l7 7 7-7',
  swap: 'M7 4L3.5 7.5 7 11M3.5 7.5H20M17 13l3.5 3.5L17 20M20.5 16.5H4',
}
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
)

export const Mark = () => (
  <span className="mark-logo" translate="no"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 23Q6 14 9 23Q14 8 19 23Q24 2 29 23" /></svg>Ricochet</span>
)

export const Bar = ({ value, label }: { value: number; label: string }) => (
  <div className="bar" role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
    <span style={{ transform: `scaleX(${value / 100})` }} />
  </div>
)

const narrow = matchMedia('(max-width: 640px)')
const useNarrow = () => useSyncExternalStore(
  (f) => { narrow.addEventListener('change', f); return () => narrow.removeEventListener('change', f) },
  () => narrow.matches,
)

// Élément signature : la trajectoire d’une pierre sur l’eau. w : largeur du dessin, x : points de chute,
// k : hauteur des arcs, from : hauteur du lancer. `passed` : part de chaque arc déjà franchie.
type Shape = { w: number; x: number[]; k: number; from?: number }
function Trajectory({ shape: { w, x, k, from = 0 }, labels, passed, className = '' }: {
  shape: Shape; labels?: [ReactNode, string][]; passed?: number[]; className?: string
}) {
  const hops = x.slice(1).map((b, i) => ({ a: x[i], b, h: (b - x[i]) * k }))
  const top = Math.max(...hops.map((p) => p.h))
  const y = Math.max(top, from) + 8
  const arc = ({ a, b, h }: (typeof hops)[number], s = 1) => `M${a} ${y}Q${(a + b) / 2} ${y - 2 * h * s} ${b} ${y}`
  const [rx, ry] = w > 500 ? [26, 5] : [16, 3.5]
  return (
    <figure className={`trajectory ${className}`}>
      <svg viewBox={`0 0 ${w} ${Math.ceil(y + 0.28 * top + 6)}`} aria-hidden="true">
        <path className="water" d={`M0 ${y}H${w}`} />
        {hops.map((p) => <path key={p.a} className="reflet" d={arc(p, -0.28)} />)}
        {passed && hops.map((p) => <path key={p.a} className="arc" d={arc(p)} />)}
        {hops.map((p, i) => {
          const part = passed ? passed[i] : 1
          return part > 0 && <path key={p.a} className="arc on" d={arc(p)} pathLength={1} strokeDasharray={`${part} 2`} style={{ animationDelay: `${(i + 1) * 90}ms` }} />
        })}
        {from > 0 && <path className="arc on" d={`M0 ${y - from}Q${x[0] * 0.7} ${y - from * 0.8} ${x[0]} ${y}`} pathLength={1} strokeDasharray="1 2" />}
        {x.map((c) => <g key={c}><ellipse className="onde" cx={c} cy={y + 1} rx={rx} ry={ry} /><ellipse className="drop" cx={c} cy={y} rx={6} ry={3.6} /></g>)}
      </svg>
      {labels && <figcaption>{labels.map(([n, l], i) => <span key={l} style={{ left: `${(x[i] / w) * 100}%` }}><b>{n}</b> {l}</span>)}</figcaption>}
    </figure>
  )
}

const WAVE = { wide: { w: 1040, x: [70, 200, 400, 670, 970], k: 0.42, from: 80 }, narrow: { w: 326, x: [38, 118, 204, 292], k: 0.5, from: 44 } }
// Quand les cartes reviennent. Sur mobile, « ce mois » et « plus tard » ne font qu’un.
export function Returns({ cards }: { cards: Card[] }) {
  const small = useNarrow()
  const [today, tomorrow, week, month, later] = landings(cards)
  const labels: [number, string][] = small
    ? [[today, 'Aujourd’hui'], [tomorrow, 'Demain'], [week, 'Semaine'], [month + later, 'Plus tard']]
    : [[today, 'Aujourd’hui'], [tomorrow, 'Demain'], [week, 'Cette semaine'], [month, 'Ce mois'], [later, 'Plus tard']]
  return <Trajectory shape={small ? WAVE.narrow : WAVE.wide} labels={labels} />
}
// Bilan d’une séance : rien ne revient le jour même.
export function Rebounds({ cards }: { cards: Card[] }) {
  const small = useNarrow()
  const [, tomorrow, week, month, later] = landings(cards)
  return <Trajectory shape={small ? { w: 326, x: [36, 120, 206, 290], k: 0.5, from: 44 } : { w: 800, x: [70, 220, 440, 730], k: 0.4, from: 80 }}
    labels={[[tomorrow, 'Demain'], [week, small ? 'Semaine' : 'Cette semaine'], [month, small ? 'Mois' : 'Ce mois'], [later, 'Plus tard']]} />
}
// Avant la première carte : la même eau, sans lancer.
export function Still() {
  const { from, ...shape } = useNarrow() ? WAVE.narrow : WAVE.wide
  return <Trajectory shape={shape} passed={[0, 0, 0, 0]} className="still" />
}
export function Intervals() {
  const small = useNarrow()
  return <Trajectory shape={small ? { w: 358, x: [36, 106, 206, 326], k: 0.45, from: 50 } : { w: 680, x: [60, 190, 390, 640], k: 0.6, from: 120 }}
    labels={small ? undefined : [['Vue', '1er rappel'], ['En route', '3 jours'], ['Solide', '10 jours'], ['Acquise', '30 jours']]} />
}
// Chaque arc se remplit avec la part des cartes qui l’ont franchi.
export function Bounces({ cards }: { cards: Card[] }) {
  const small = useNarrow()
  const counts = LEVELS.map((_, i) => cards.filter((c) => level(c) === i).length)
  const passed = [1, 2, 3, 4].map((i) => (cards.length ? counts.slice(i).reduce((a, b) => a + b, 0) / cards.length : 0))
  return <Trajectory className="levels" shape={small ? { w: 358, x: [28, 90, 162, 246, 330], k: 0.5 } : { w: 656, x: [40, 150, 290, 450, 610], k: 0.42 }}
    labels={LEVELS.map((l, i) => [counts[i], l])} passed={passed} />
}

const HOPS = [2, 12, 24, 38, 54]
export const Hops = ({ n, label, grow }: { n: number; label?: string; grow?: boolean }) => (
  <svg className={grow ? 'hops grow' : 'hops'} viewBox="0 0 56 18" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
    {HOPS.slice(1).map((b, i) => {
      const a = HOPS[i]
      return <path key={b} className={i < n ? 'on' : ''} pathLength={1} d={`M${a} 16Q${(a + b) / 2} ${16 - (b - a) * 1.9} ${b} 16`} />
    })}
  </svg>
)
export const CardRow = ({ card }: { card: Card }) => (
  <li><span className="term">{card.term}</span><span className="def">{card.definition}</span><Hops n={level(card)} label={LEVELS[level(card)]} /></li>
)
export const listHops = (cards: Card[]) => Math.round(progress(cards) / 25)

export const Empty = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="empty"><h1>{title}</h1>{children}</div>
)
