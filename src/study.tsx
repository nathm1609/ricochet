import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent } from 'react'
import { check, choices, daysUntil, grade, level, pick, shuffle, type Card, type Side, type Verdict } from './core.ts'
import { Bar, CardRow, Empty, Hops, Icon, Rebounds } from './ui.tsx'

export const MODES = {
  apprendre: { name: 'Apprendre', text: 'Choix multiple, puis réponse écrite. Chaque erreur revient jusqu’à être réussie.' },
  cartes: { name: 'Cartes', text: 'Retourne la carte, puis dis si tu savais.' },
  ecrire: { name: 'Écrire', text: 'Réponds de mémoire, au clavier. Le plus exigeant.' },
  test: { name: 'Test', text: 'Jusqu’à 20 questions, note à la fin.' },
  associer: { name: 'Associer', text: 'Des paires contre la montre. Hors progression.' },
}
export type Mode = keyof typeof MODES
type Props = { cards: Card[]; mode: Mode; early: boolean; onGrade: (card: Card, ok: boolean) => void; onExit: () => void }

const typing = (e: KeyboardEvent) => (e.target as HTMLElement).closest('input, textarea, select, button, a')
function useKeys(handler: (e: KeyboardEvent) => void) {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    const f = (e: KeyboardEvent) => !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat && ref.current(e)
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])
}

export function Study(props: Props) {
  const { cards, mode, early, onExit, onGrade } = props
  const [side, setSide] = useState<Side>(() => (localStorage.getItem('ricochet:sens') === 'definition' ? 'definition' : 'term'))
  const [round, setRound] = useState(0)
  const [done, setDone] = useState(0)
  // La sélection est figée au début du tour : noter une carte ne doit pas la rebattre.
  const items = useMemo(() => pick(cards, mode === 'associer' ? 6 : 20, early || mode === 'associer'), [round, mode])
  const [result, setResult] = useState<{ ok: number; total: number; note?: string } | null>(null)
  // Une seule note par carte et par tour : la première réponse dit ce qui était vraiment su.
  const graded = useRef(new Map<string, boolean>())
  const gradeOnce = (c: Card, ok: boolean) => {
    if (graded.current.has(c.id)) return
    graded.current.set(c.id, ok)
    onGrade(c, ok)
  }
  const again = () => {
    graded.current.clear()
    setResult(null)
    setDone(0)
    setRound((r) => r + 1)
  }
  const swap = () => {
    const next = side === 'term' ? 'definition' : 'term'
    localStorage.setItem('ricochet:sens', next)
    setSide(next)
    again()
  }
  useKeys((e) => e.key === 'Escape' && onExit())
  const shared = { items, side, pool: cards, onGrade: gradeOnce, onStep: setDone, onEnd: (ok: number, total: number, note?: string) => setResult({ ok, total, note }) }
  const seen = cards.filter((c) => graded.current.has(c.id))
  const missed = seen.filter((c) => !graded.current.get(c.id))
  const Body = { apprendre: Learn, ecrire: Learn, cartes: Flip, test: Exam, associer: Match }[mode]

  return (
    <div className="study">
      <header>
        <button className="ghost square" onClick={onExit} aria-label="Quitter la séance"><Icon name="close" /></button>
        <Bar value={result ? 100 : items.length ? (done / items.length) * 100 : 0} label="Avancement de la séance" />
        {mode === 'associer' ? <span /> : (
          <button className="ghost swap" onClick={swap} title="Recommence le tour dans l’autre sens">
            <Icon name="swap" /><span className="by">Répondre par : </span><span className="fixed">{side === 'term' ? 'terme' : 'définition'}</span>
          </button>
        )}
      </header>
      {!items.length ? (
        <main className="stage"><Empty title="Rien à étudier pour l’instant."><button className="primary" onClick={onExit}>Revenir</button></Empty></main>
      ) : result ? (
        <>
          <main className="result">
            <section className="lake today">
              <h1>{result.note ?? `${result.ok} sur ${result.total}`} <span className="muted">{result.note ? 'pour tout associer.' : result.ok === result.total ? 'du premier coup, sans erreur.' : 'du premier coup.'}</span></h1>
              {seen.length > 0 && <Rebounds cards={seen} />}
            </section>
            {missed.length > 0 && <section><h2>À retravailler</h2><ul className="cards">{missed.map((c) => <CardRow key={c.id} card={c} />)}</ul></section>}
          </main>
          <footer className="foot slim">
            <div />
            <div className="actions"><button onClick={onExit}>Terminer</button><button className="primary" onClick={again} autoFocus>Faire un autre tour</button></div>
          </footer>
        </>
      ) : (
        <Body key={round} {...shared} mcq={mode === 'apprendre'} />
      )}
    </div>
  )
}

type BodyProps = {
  items: Card[]; side: Side; pool: Card[]; mcq: boolean
  onGrade: (c: Card, ok: boolean) => void; onStep: (n: number) => void; onEnd: (ok: number, total: number, note?: string) => void
}
const flip = (s: Side): Side => (s === 'term' ? 'definition' : 'term')
const othersOf = (pool: Card[], card: Card, side: Side) => pool.filter((c) => c.id !== card.id && c[side] !== card[side]).map((c) => c[side])
const len = (s: string) => (s.length > 160 ? 'q long' : s.length > 60 ? 'q mid' : 'q')

// ---------- Apprendre et Écrire ----------
function Learn({ items, side, pool, mcq, onGrade, onStep, onEnd }: BodyProps) {
  const [queue, setQueue] = useState(() => items.map((card) => ({ card, choose: mcq && level(card) < 2 && choices(card, pool, side).length > 2 })))
  const [typed, setTyped] = useState('')
  const [answer, setAnswer] = useState<{ given: string; verdict: Verdict } | null>(null)
  const missed = useRef(new Set<string>())
  const finished = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  const { card, choose } = queue[0]
  const options = useMemo(() => (choose ? choices(card, pool, side) : []), [queue])
  useEffect(() => { if (!answer) input.current?.focus() }, [queue, answer])

  // Même calcul que l’enregistrement : une carte ratée dans ce tour garde sa note de raté.
  const after = answer && answer.verdict !== 'wrong' && !choose ? grade(card, !missed.current.has(card.id)) : null
  const days = after ? daysUntil(after.due) : 0
  const submit = (given: string) => {
    if (answer || !given.trim()) return
    setAnswer({ given, verdict: choose ? (given === card[side] ? 'exact' : 'wrong') : check(given, card[side], othersOf(pool, card, side)) })
  }
  const next = (ok = answer!.verdict !== 'wrong') => {
    const rest = queue.slice(1)
    if (!ok) {
      missed.current.add(card.id)
      onGrade(card, false)
      rest.splice(3, 0, { card, choose })
    } else if (choose) rest.splice(4, 0, { card, choose: false })
    else {
      onGrade(card, !missed.current.has(card.id))
      onStep(++finished.current)
    }
    if (!rest.length) return onEnd(items.length - missed.current.size, items.length)
    setQueue(rest)
    setTyped('')
    setAnswer(null)
  }
  useKeys((e) => {
    if (answer && e.key === 'Enter') { e.preventDefault(); next() }
    else if (choose && options[+e.key - 1] !== undefined) submit(options[+e.key - 1])
  })

  return (
    <>
      <main className="stage">
        <p className={len(card[flip(side)])}>{card[flip(side)]}</p>
        {choose ? (
          <div className="options" role="group" aria-label="Choisis la réponse">
            {options.map((o, i) => (
              <button key={o} onClick={() => submit(o)} aria-disabled={!!answer}
                className={answer ? (o === card[side] ? 'right' : o === answer.given ? 'bad' : 'dim') : ''}>
                <kbd>{answer && o === card[side] ? <Icon name="check" /> : answer && o === answer.given ? <Icon name="close" /> : i + 1}</kbd><span>{o}</span>
              </button>
            ))}
          </div>
        ) : (
          <form id="written" className={answer ? (answer.verdict === 'wrong' ? 'bad' : 'right') : ''} onSubmit={(e: FormEvent) => { e.preventDefault(); submit(typed) }}>
            <input ref={input} className="answer" value={typed} onChange={(e) => setTyped(e.target.value)} readOnly={!!answer}
              aria-label="Ta réponse" placeholder="Ta réponse" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
          </form>
        )}
      </main>
      <footer className={answer ? (answer.verdict === 'wrong' ? 'foot bad' : 'foot right') : 'foot'}>
        {answer && <span className="badge"><Icon name={answer.verdict === 'wrong' ? 'close' : 'check'} /></span>}
        <div role="status">
          {!answer ? <span className="muted">{choose ? `Choisis ${side === 'term' ? 'le bon terme' : 'la bonne définition'}.` : 'Réponds de mémoire.'}</span>
            : answer.verdict === 'wrong' ? <><b>Pas encore</b><span>Réponse : {card[side]}</span></>
            : <><b>{answer.verdict === 'close' ? 'Accepté' : 'Juste'}</b>
              {answer.verdict === 'close' && <span>S’écrit : {card[side]}</span>}
              <span>{choose ? 'À écrire de mémoire bientôt.' : days > 1 ? `Prochain rebond dans ${days} jours.` : 'Prochain rebond demain.'}</span></>}
        </div>
        {after && <Hops n={level({ ...card, fsrs: after })} grow />}
        <div className="actions">
          {answer?.verdict === 'wrong' && !choose && <button onClick={() => next(true)}>J’avais raison</button>}
          {!answer && <button onClick={() => setAnswer({ given: '', verdict: 'wrong' })}>Je ne sais pas</button>}
          {answer ? <button className="primary" onClick={() => next()}>Continuer</button>
            : !choose && <button className="primary" form="written" disabled={!typed.trim()}>Vérifier</button>}
        </div>
      </footer>
    </>
  )
}

// ---------- Cartes ----------
function Flip({ items, side, onGrade, onStep, onEnd }: BodyProps) {
  const [queue, setQueue] = useState(items)
  const [open, setOpen] = useState(false)
  const missed = useRef(new Set<string>())
  const finished = useRef(0)
  const el = useRef<HTMLButtonElement>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean; log: [number, number][] } | null>(null)
  const swiped = useRef(false)
  const card = queue[0]

  const answer = (ok: boolean) => {
    onGrade(card, ok)
    const rest = queue.slice(1)
    if (ok) onStep(++finished.current)
    else { missed.current.add(card.id); rest.push(card) }
    if (!rest.length) return onEnd(items.length - missed.current.size, items.length)
    setOpen(false)
    setQueue(rest)
  }
  useKeys((e) => {
    if (e.key === ' ' && !(e.target as HTMLElement).closest('button')) { e.preventDefault(); setOpen(!open) }
    if (open && e.key === 'ArrowLeft') answer(false)
    if (open && e.key === 'ArrowRight') answer(true)
  })
  const down = (e: PointerEvent) => {
    swiped.current = false
    if (open) drag.current = { x: e.clientX, y: e.clientY, moved: false, log: [[e.timeStamp, e.clientX]] }
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    if (!d.moved) {
      if (Math.abs(dx) < 10) return
      d.moved = true
      el.current!.setPointerCapture(e.pointerId)
    }
    d.log = [...d.log.slice(-4), [e.timeStamp, e.clientX]]
    el.current!.style.transition = 'none'
    el.current!.style.transform = `translateX(${dx}px) rotate(${dx / 40}deg)`
  }
  const up = (e: PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d?.moved) return
    swiped.current = true
    const [t, x] = d.log[0]
    // position projetée : un geste vif suffit, même court
    const end = e.clientX - d.x + ((e.clientX - x) / Math.max(1, e.timeStamp - t)) * 100
    el.current!.style.transition = el.current!.style.transform = ''
    if (e.type === 'pointerup' && Math.abs(end) > 110) answer(end > 0)
  }

  return (
    <>
      <main className="stage">
        <button type="button" ref={el} key={card.id + queue.length} className={open ? 'card open' : 'card'} onClick={() => !swiped.current && setOpen(!open)}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          aria-label={open ? `Réponse : ${card[side]}` : `${card[flip(side)]}. Retourner la carte`}>
          <span className="inner">
            <span className="face"><span className={len(card[flip(side)])}>{card[flip(side)]}</span></span>
            <span className="face verso"><span className="recall">{card[flip(side)]}</span><span className={len(card[side])}>{card[side]}</span></span>
          </span>
        </button>
      </main>
      <footer className="foot">
        <div className="muted">{open ? 'Glisse la carte ou utilise les boutons.' : 'Réponds dans ta tête avant de retourner.'}</div>
        <div className="actions">
          {open ? <><button onClick={() => answer(false)}>À revoir</button><button className="primary" onClick={() => answer(true)}>Je savais</button></>
            : <button key="flip" className="primary" onClick={() => setOpen(true)}>Retourner</button>}
        </div>
      </footer>
    </>
  )
}

// ---------- Test ----------
function Exam({ items, side, pool, onGrade, onStep, onEnd }: BodyProps) {
  const questions = useMemo(() => items.map((card, i) => {
    const opts = choices(card, pool, side)
    const kind = opts.length < 2 ? 'write' : (['write', 'choose', 'truth'] as const)[i % 3]
    const shown = kind === 'truth' && Math.random() < 0.5 ? opts.find((o) => o !== card[side])! : card[side]
    return { card, kind, opts, shown }
  }), [])
  const [given, setGiven] = useState<Record<string, string>>({})
  const [marked, setMarked] = useState(false)
  const right = ({ card, kind, shown }: (typeof questions)[number]) => {
    const g = given[card.id] ?? ''
    if (kind === 'write') return check(g, card[side], othersOf(pool, card, side)) !== 'wrong'
    return kind === 'choose' ? g === card[side] : g === (shown === card[side] ? 'Vrai' : 'Faux')
  }
  const score = marked ? questions.filter(right).length : 0
  const set = (id: string, v: string) => {
    const next = { ...given, [id]: v }
    setGiven(next)
    onStep(Object.values(next).filter((x) => x.trim()).length)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    // Reconnaître n'est pas se rappeler : seule une réponse écrite juste fait progresser.
    for (const q of questions) if (!right(q) || q.kind === 'write') onGrade(q.card, right(q))
    setMarked(true)
    scrollTo(0, 0)
  }
  const missing = questions.length - Object.values(given).filter((x) => x.trim()).length
  return (
    <form className="exam" onSubmit={submit}>
      <h1>{marked ? <>{score} sur {questions.length} <span className="muted">{score > 1 ? 'réponses justes.' : 'réponse juste.'}</span></> : <>Test. <span className="muted">{questions.length > 1 ? `${questions.length} questions` : 'Une question'}, sans correction avant la fin.</span></>}</h1>
      <ol>
        {questions.map((q) => (
          <li key={q.card.id}>
            <fieldset disabled={marked}>
              <legend>{q.card[flip(side)]}</legend>
              {q.kind === 'write' ? (
                <input value={given[q.card.id] ?? ''} onChange={(e) => set(q.card.id, e.target.value)} aria-label="Ta réponse" placeholder="Ta réponse"
                  autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} />
              ) : (
                <>
                  {q.kind === 'truth' && <p className="muted">{q.shown}</p>}
                  <div className={q.kind === 'truth' ? 'radios pair' : 'radios'}>
                    {(q.kind === 'truth' ? ['Vrai', 'Faux'] : q.opts).map((o) => (
                      <label key={o} className={marked && given[q.card.id] === o && !right(q) ? 'bad' : ''}><input type="radio" name={q.card.id} checked={given[q.card.id] === o} onChange={() => set(q.card.id, o)} />{o}</label>
                    ))}
                  </div>
                </>
              )}
            </fieldset>
            <p className={marked ? (right(q) ? 'mark right' : 'mark bad') : 'mark'}>{marked && <><Icon name={right(q) ? 'check' : 'close'} /><span>{right(q) ? 'Juste' : `Réponse : ${q.card[side]}`}</span></>}</p>
          </li>
        ))}
      </ol>
      <footer className="foot">
        <div className="muted">{marked ? score === questions.length ? 'Aucune erreur.' : 'Tes erreurs reviendront bientôt.' : missing ? `${missing} sans réponse` : 'Tout est rempli.'}</div>
        <div className="actions">
          {marked ? <button key="end" type="button" className="primary" onClick={() => onEnd(score, questions.length)}>Terminer le test</button>
            : <button key="ok" className="primary">Corriger le test</button>}
        </div>
      </footer>
    </form>
  )
}

// ---------- Associer ----------
function Match({ items, onStep, onEnd }: BodyProps) {
  const tiles = useMemo(() => shuffle(items.flatMap((c) => (['term', 'definition'] as const).map((s) => ({ key: c.id + s, side: s, card: c })))), [])
  const [picked, setPicked] = useState<string | null>(null)
  const [gone, setGone] = useState<string[]>([])
  const [bad, setBad] = useState<string[]>([])
  const [start] = useState(() => performance.now())
  const [now, setNow] = useState(start)
  useEffect(() => {
    const t = setInterval(() => setNow(performance.now()), 100)
    return () => clearInterval(t)
  }, [])
  const secs = (t: number) => `${((t - start) / 1000).toFixed(1).replace('.', ',')} s`
  const choose = (t: (typeof tiles)[number]) => {
    setBad([])
    const p = tiles.find((x) => x.key === picked)
    if (!p || p.key === t.key) return setPicked(p ? null : t.key)
    setPicked(null)
    // Deux cartes peuvent partager un terme ou une définition : on compare les textes.
    const [a, b] = p.side === 'term' ? [p, t] : [t, p]
    const pair = a.side !== b.side && items.some((c) => c.term === a.card.term && c.definition === b.card.definition)
    if (!pair) return setBad([p.key, t.key])
    const next = [...gone, p.key, t.key]
    setGone(next)
    onStep(next.length / 2)
    if (next.length === tiles.length) onEnd(items.length, items.length, secs(performance.now()))
  }
  return (
    <>
      <main className="tiles">
        {tiles.map((t) => (
          <button key={t.key} onClick={() => choose(t)} disabled={gone.includes(t.key)} aria-pressed={picked === t.key}
            className={bad.includes(t.key) ? 'bad' : ''}><span>{t.card[t.side]}</span></button>
        ))}
      </main>
      <footer className="foot slim"><div className="muted" role="status">{bad.length ? 'Ces deux-là ne vont pas ensemble.' : 'Touche un terme, puis sa définition.'}</div><b className="clock">{secs(now)}</b></footer>
    </>
  )
}
