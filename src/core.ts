import { createEmptyCard, fsrs, Rating, type CardInput } from 'ts-fsrs'

export type Card = { id: string; term: string; definition: string; fsrs: CardInput | null }
export type List = { id: string; title: string; updated_at: string; cards: Card[] }
export type Row = Pick<Card, 'id' | 'term' | 'definition'>
export type Side = 'term' | 'definition'

// ---------- Import ----------
export const SEPARATORS = {
  tab: { label: 'Tabulation', re: /\t+/ },
  arrow: { label: 'Égal ou flèche', re: /\s*(?:=>|->|→|=)\s*/ },
  dash: { label: 'Tiret', re: /\s+[-–—]\s+/ },
  colon: { label: 'Deux-points', re: /\s*:\s+/ },
  semicolon: { label: 'Point-virgule', re: /\s*;\s*/ },
  comma: { label: 'Virgule', re: /\s*,\s*/ },
} as const
export type Sep = keyof typeof SEPARATORS | 'lines'

const splitLines = (text: string) =>
  text.split(/\r?\n/).map((l) => l.replace(/^ *(?:[-•*]|\d+[.)]) +/, '').replace(/^ +| +$/g, '')).filter((l) => l.trim())

export function detect(text: string): Sep {
  let lines = splitLines(text)
  let keys = Object.keys(SEPARATORS) as (keyof typeof SEPARATORS)[]
  // Tout sur une ligne : le point-virgule sépare les cartes si chaque morceau se coupe encore.
  const parts = lines.length === 1 ? lines[0].split(';').filter((l) => l.trim()) : []
  const inner = keys.filter((k) => k !== 'semicolon')
  if (parts.length > 1 && inner.some((k) => parts.every((l) => cut(l, SEPARATORS[k].re)))) [lines, keys] = [parts, inner]
  const cover = (k: keyof typeof SEPARATORS) => lines.filter((l) => cut(l, SEPARATORS[k].re)).length / (lines.length || 1)
  return keys.find((k) => cover(k) >= 0.8) ?? keys.reduce((a, b) => (cover(b) > cover(a) ? b : a))
}

// Coupe au premier séparateur : la définition peut le contenir à nouveau.
function cut(line: string, re: RegExp): [string, string] | null {
  const m = re.exec(line)
  if (!m) return null
  const a = line.slice(0, m.index).trim()
  const b = line.slice(m.index + m[0].length).trim()
  return a && b ? [a, b] : null
}

// shortcut: pas de CSV entre guillemets, à ajouter si un export en a besoin.
// `rows` garde l’ordre du texte : une ligne sans séparateur y est une chaîne seule.
export function parse(text: string, sep: Sep): { rows: ([string, string] | string)[]; pairs: [string, string][]; skipped: string[] } {
  let lines = splitLines(text)
  const rows: ([string, string] | string)[] = []
  if (sep === 'lines') {
    for (let i = 0; i < lines.length; i += 2) rows.push(lines[i + 1] ? [lines[i].trim(), lines[i + 1].trim()] : lines[i])
  } else {
    if (lines.length === 1 && sep !== 'semicolon') lines = lines[0].split(';').filter((l) => l.trim())
    for (const l of lines) rows.push(cut(l, SEPARATORS[sep].re) ?? l.trim())
  }
  return { rows, pairs: rows.filter((r) => typeof r !== 'string'), skipped: rows.filter((r) => typeof r === 'string') }
}

// ---------- Correction des réponses écrites ----------
const flat = (s: string) => s.toLowerCase().normalize('NFC').replace(/[.,!?;:'’"«»()…-]/g, ' ').replace(/\s+/g, ' ').trim()
const bare = (s: string) => flat(s).replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')

function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}

export type Verdict = 'exact' | 'close' | 'wrong'
export function check(typed: string, expected: string, others: string[] = []): Verdict {
  const raw = (s: string) => s.toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim()
  if (!raw(typed)) return 'wrong'
  if (raw(typed) === raw(expected)) return 'exact'
  // Chiffres et symboles : une « faute de frappe » change le sens (1914 / 1915, -5 / 5).
  if (/\d/.test(expected) || !flat(expected)) return 'wrong'
  const variants = [expected, ...expected.split(/[/;]/)].flatMap((v) => [v, v.replace(/\([^)]*\)/g, '')]).filter((v) => flat(v))
  if (variants.some((v) => flat(v) === flat(typed))) return 'exact'
  if (others.some((o) => flat(o) === flat(typed))) return 'wrong'
  const t = bare(typed)
  return variants.some((v) => {
    const b = bare(v)
    return b === t || distance(t, b) <= (b.length >= 10 ? 2 : b.length >= 5 ? 1 : 0)
  }) ? 'close' : 'wrong'
}

// ---------- Mémoire ----------
const scheduler = fsrs({ request_retention: 0.9, enable_short_term: false })
export const grade = (card: Card, ok: boolean, now = new Date()): CardInput =>
  scheduler.next(card.fsrs ?? createEmptyCard(now), now, ok ? Rating.Good : Rating.Again).card

// Rebonds 0 à 4, d'après le nombre de jours pendant lesquels le souvenir tient.
export const LEVELS = ['Nouvelle', 'Vue', 'En route', 'Solide', 'Acquise']
export const level = (c: Card) => (c.fsrs ? 1 + [3, 10, 30].filter((d) => c.fsrs!.stability >= d).length : 0)
export const progress = (cards: Card[]) =>
  cards.length ? Math.round((cards.reduce((s, c) => s + level(c), 0) / (4 * cards.length)) * 100) : 0

export function isDue(c: Card, now = new Date()) {
  const end = new Date(now)
  end.setHours(23, 59, 59, 999)
  return !!c.fsrs && new Date(c.fsrs.due) <= end
}

// Jours de calendrier avant le retour d’une carte : 0 aujourd’hui (ou en retard), 1 demain.
export function daysUntil(due: Date | string | number, now = new Date()) {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5
  return Math.max(0, day(new Date(due)) - day(now))
}
// Cartes déjà vues, selon leur retour : aujourd’hui, demain, sous 7 jours, sous 30 jours, plus tard.
export function landings(cards: Card[], now = new Date()): number[] {
  const n = [0, 0, 0, 0, 0]
  for (const { fsrs } of cards) if (fsrs) {
    const d = daysUntil(fsrs.due, now)
    n[d < 1 ? 0 : d < 2 ? 1 : d <= 7 ? 2 : d <= 30 ? 3 : 4]++
  }
  return n
}

export function shuffle<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// À revoir d'abord, puis nouvelles, puis (dans une liste) les prochaines échéances.
export function pick(cards: Card[], n: number, early: boolean, now = new Date()): Card[] {
  const due = cards.filter((c) => isDue(c, now))
  const fresh = cards.filter((c) => !c.fsrs)
  const rest = early ? cards.filter((c) => c.fsrs && !isDue(c, now)) : []
  const byDate = (a: Card, b: Card) => +new Date(a.fsrs!.due) - +new Date(b.fsrs!.due)
  return shuffle([...due.sort(byDate), ...fresh, ...rest.sort(byDate)].slice(0, n))
}

export function choices(card: Card, pool: Card[], side: Side): string[] {
  const seen = new Set([flat(card[side]) || card[side]])
  const wrong = shuffle(pool).map((c) => c[side]).filter((v) => {
    const k = flat(v) || v
    return seen.has(k) ? false : (seen.add(k), true)
  })
  return shuffle([card[side], ...wrong.slice(0, 3)])
}
