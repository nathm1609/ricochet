import { StrictMode, useEffect, useMemo, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import type { User } from '@supabase/supabase-js'
import '@fontsource-variable/instrument-sans'
import './style.css'
import { detect, grade, isDue, parse, progress, SEPARATORS, type Card, type List, type Row, type Sep } from './core.ts'
import { nameOf, openStore, supabase } from './store.ts'
import { MODES, Study, type Mode } from './study.tsx'
import { Bounces, CardRow, Hops, Icon, Intervals, listHops, Mark, Returns, Still } from './ui.tsx'

const go = (path: string) => { location.hash = path }
const plural = (n: number, one: string, many = one + 's') => `${n} ${n > 1 ? many : one}`

function useRoute() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const f = () => { setHash(location.hash); scrollTo(0, 0) }
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  return hash.replace(/^#\/?/, '').split('/')
}

function Root() {
  const [user, setUser] = useState<User | null | undefined>(supabase ? undefined : null)
  // Le code reçu par courriel connecte déjà : on reste ici tant que le nouveau mot de passe n’est pas enregistré.
  const [resetting, setResetting] = useState(false)
  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_, session) =>
      // garder le même objet au rafraîchissement du jeton, sinon tout se recharge en pleine séance
      setUser((old) => (old && old.id === session?.user.id ? old : session?.user ?? null)))
    return () => data.subscription.unsubscribe()
  }, [])
  if (user === undefined) return null
  if (supabase && (!user || resetting)) return <Auth onResetting={setResetting} />
  return <App key={user?.id} user={user} />
}

const AUTH = {
  connexion: 'Me connecter',
  creation: 'Créer mon compte',
  oubli: 'Recevoir un code',
  code: 'Changer mon mot de passe',
}
function Auth({ onResetting }: { onResetting: (on: boolean) => void }) {
  const [step, setStep] = useState<keyof typeof AUTH>('connexion')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const show = (s: typeof step) => { setStep(s); setMessage(''); onResetting(false) }

  const send = async (f: Record<string, string>) => {
    const auth = supabase!.auth
    if (step === 'connexion') return (await auth.signInWithPassword({ email: f.email, password: f.password })).error
    if (step === 'oubli') {
      const { error } = await auth.resetPasswordForEmail(f.email)
      if (!error) show('code')
      return error
    }
    if (step === 'code') {
      onResetting(true)
      // Le code ne sert qu’une fois : après un échec d’enregistrement, la session est déjà ouverte.
      if (!(await auth.getSession()).data.session) {
        const { error } = await auth.verifyOtp({ email: f.email, token: f.code.trim(), type: 'recovery' })
        if (error) return error
      }
      const { error } = await auth.updateUser({ password: f.password })
      if (error && error.code !== 'same_password') return error
      onResetting(false)
      return null
    }
    const { data, error } = await auth.signUp({ email: f.email, password: f.password, options: { data: { name: f.name.trim() } } })
    if (!error && !data.session) setMessage('Compte créé. Ouvre le lien reçu par courriel, puis connecte-toi.')
    return error
  }
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    setBusy(true)
    setMessage('')
    const error = await send(f)
    setBusy(false)
    if (!error) return
    const known: Record<string, string> = {
      invalid_credentials: 'Courriel ou mot de passe incorrect.',
      user_already_exists: 'Ce courriel a déjà un compte. Connecte-toi.',
      weak_password: 'Mot de passe trop simple. Essaie plus long.',
      signup_disabled: 'La création de comptes est fermée.',
      email_not_confirmed: 'Ouvre d’abord le lien reçu par courriel.',
      otp_expired: 'Code incorrect ou expiré. Vérifie-le ou demandes-en un nouveau.',
      over_email_send_rate_limit: 'Trop de demandes. Attends un peu, puis réessaie.',
      over_request_rate_limit: 'Trop d’essais. Attends quelques minutes, puis réessaie.',
      email_address_not_authorized: 'L’envoi de courriels n’est pas encore activé.',
    }
    setMessage(known[error.code ?? ''] ?? (step === 'oubli' ? 'Envoi impossible pour l’instant. Réessaie plus tard.' : 'Connexion impossible. Vérifie le réseau, puis réessaie.'))
  }
  return (
    <div className="auth">
    <aside className="lake"><Mark /><p>Plus tu te souviens, plus la carte part loin avant de revenir.</p><Intervals /></aside>
    <main>
      <Mark />
      <div className="center">
      {step === 'oubli' ? <h1>Mot de passe oublié ? <span className="muted">Reçois un code par courriel pour en choisir un autre.</span></h1>
        : step === 'code' ? <h1>Regarde tes courriels. <span className="muted">Si ce compte existe, un code vient de partir.</span></h1>
        : <h1>Apprends tes listes. <span className="muted">Chaque rappel réussi rebondit plus loin.</span></h1>}
      <form onSubmit={submit}>
        {step === 'creation' && <label>Prénom<input name="name" required maxLength={40} autoComplete="given-name" /></label>}
        <label>Courriel<input name="email" type="email" required spellCheck={false} readOnly={step === 'code'} autoComplete="email" /></label>
        {step === 'code' && <label>Code à 6 chiffres<input name="code" required autoFocus inputMode="numeric" pattern="\s*[0-9]{6}\s*" title="Les 6 chiffres reçus par courriel" autoComplete="one-time-code" /></label>}
        {step !== 'oubli' && <label key={step}>{step === 'code' ? 'Nouveau mot de passe' : 'Mot de passe'}<input name="password" type="password" required minLength={8} autoComplete={step === 'connexion' ? 'current-password' : 'new-password'} /></label>}
        <button className="primary" disabled={busy}>{AUTH[step]}</button>
        <p className="error" role="alert">{message}</p>
      </form>
      <div className="alt">
        {step === 'connexion' ? <>
          <button className="link" disabled={busy} onClick={() => show('creation')}>Créer un compte</button>
          <button className="link" disabled={busy} onClick={() => show('oubli')}>Mot de passe oublié ?</button>
        </> : <>
          <button className="link" disabled={busy} onClick={() => show('connexion')}>{step === 'creation' ? 'J’ai déjà un compte' : 'Retour'}</button>
          {step === 'code' && <button className="link" disabled={busy} onClick={() => show('oubli')}>Renvoyer un code</button>}
        </>}
      </div>
      </div>
    </main>
    </div>
  )
}

function App({ user }: { user: User | null }) {
  const store = useMemo(() => openStore(user?.id ?? null), [])
  const [lists, setLists] = useState<List[] | null>(null)
  const [error, setError] = useState('')
  const [page, id, mode] = useRoute()

  const load = () => store.load().then((l) => { setLists(l); setError('') }, () => setError('Tes listes ne se chargent pas. Vérifie le réseau.'))
  useEffect(() => {
    load()
    // Une réponse donnée hors ligne part dès le retour du réseau.
    addEventListener('online', load)
    return () => removeEventListener('online', load)
  }, [])

  const onGrade = (card: Card, ok: boolean) => {
    const fsrs = grade(card, ok)
    setLists((ls) => ls!.map((l) => ({ ...l, cards: l.cards.map((c) => (c.id === card.id ? { ...c, fsrs } : c)) })))
    store.grade(card.id, fsrs).then(() => setError(''), () => setError('Hors ligne : ta progression partira au retour du réseau.'))
  }
  const list = lists?.find((l) => l.id === id)
  const banner = error && <div className="banner" role="alert"><span>{error}</span><button onClick={load}>Réessayer</button></div>

  if (!lists) return <>{banner}<main className="page" aria-busy="true">{!error && <div className="skeleton" />}</main></>
  if (page === 'etudier' && (id === 'tout' || list)) {
    const m = (mode in MODES ? mode : 'apprendre') as Mode
    return <>{banner}<Study key={id + m} mode={m} cards={list ? list.cards : lists.flatMap((l) => l.cards)} early={!!list} onGrade={onGrade} onExit={() => go(list ? `liste/${id}` : '')} /></>
  }
  if (page === 'editer' && (id === 'nouvelle' || list))
    return <Editor key={id} list={list} draftKey={`ricochet:brouillon:${user?.id ?? 'essai'}:${id}`} onSave={async (l) => { await store.save(l); await load(); go(`liste/${l.id}`) }} />
  return (
    <>
      {banner}
      <header className="top">
        <a href="#/" aria-label="Ricochet, mes listes"><Mark /></a>
        {user ? <span className="who"><span>{nameOf(user)}</span><button className="link" onClick={() => supabase!.auth.signOut({ scope: 'local' })}>Déconnexion</button></span>
          : <span className="muted">Mode essai, sur cet appareil seulement</span>}
      </header>
      {page === 'liste' && list
        ? <Detail list={list} onRemove={async () => { await store.remove(list.id); go(''); await load() }} />
        : <Library lists={lists} name={user ? nameOf(user) : ''} />}
    </>
  )
}

function Library({ lists, name }: { lists: List[]; name: string }) {
  const all = lists.flatMap((l) => l.cards)
  const due = all.filter((c) => isDue(c)).length
  const fresh = all.filter((c) => !c.fsrs).length
  if (!lists.length)
    return (
      <main className="page">
        <section className="lake today">
          <h1>{name ? `Bienvenue ${name}.` : 'Colle une liste.'} <span className="muted">Ricochet en fait des cartes.</span></h1>
          <a className="btn primary" href="#/editer/nouvelle">Créer ma première liste</a>
          <Still />
        </section>
        <h2>Ce que tu peux coller</h2>
        <ul className="formats">
          <li><b>Une carte par ligne</b><span className="muted">chien - dog</span></li>
          <li><b>Un tableau</b><span className="muted">Copié d’Excel ou de Sheets, deux colonnes</span></li>
          <li><b>Deux lignes par carte</b><span className="muted">Le terme, puis sa définition</span></li>
        </ul>
      </main>
    )
  return (
    <main className="page">
      <section className="lake today">
        <h1>{due ? <>{plural(due, 'carte')} à revoir aujourd’hui. {due + fresh < all.length && <span className="muted">Les autres reviennent plus tard.</span>}</>
          : fresh ? <>Rien à revoir. <span className="muted">{plural(fresh, 'nouvelle carte', 'nouvelles cartes')} à découvrir.</span></>
          : <>Tout est à jour. <span className="muted">Tes cartes reviennent bientôt.</span></>}</h1>
        {due + fresh > 0 && <a className="btn primary" href="#/etudier/tout/apprendre">{due ? 'Réviser maintenant' : 'Découvrir les cartes'}</a>}
        {fresh < all.length ? <Returns cards={all} /> : <Still />}
      </section>
      <div className="head"><h2>Mes listes</h2><a className="btn" href="#/editer/nouvelle">Nouvelle liste</a></div>
      <ul className="lists">
        {lists.map((l) => {
          const n = l.cards.filter((c) => isDue(c)).length, neuf = l.cards.filter((c) => !c.fsrs).length, p = progress(l.cards)
          return (
            <li key={l.id}><a href={`#/liste/${l.id}`}>
              <span className="name">{l.title}</span>
              <span className="count muted">{plural(l.cards.length, 'carte')}</span>
              <span className={n ? 'due on' : 'due'}>{n ? `${n} à revoir` : neuf ? plural(neuf, 'nouvelle') : 'À jour'}</span>
              <Hops n={listHops(l.cards)} /><span className="pct"><span className="sr">Maîtrise : </span>{p} %</span><Icon name="chevron" />
            </a></li>
          )
        })}
      </ul>
    </main>
  )
}

function Detail({ list, onRemove }: { list: List; onRemove: () => Promise<void> }) {
  const [asking, setAsking] = useState(false)
  const [failed, setFailed] = useState(false)
  const others = (Object.keys(MODES) as Mode[]).filter((m) => m !== 'apprendre' && (m !== 'associer' || list.cards.length > 1))
  return (
    <main className="page detail">
      <div className="title">
        <a className="link back" href="#/"><Icon name="back" />Mes listes</a>
        <h1>{list.title}</h1>
        <a className="btn" href={`#/editer/${list.id}`}>Modifier</a>
      </div>
      <section className="memory" aria-label="Progression">
        <Bounces cards={list.cards} />
        <p>{progress(list.cards)} % de maîtrise. <span className="muted">Une carte est acquise quand tu la retiens un mois.</span></p>
      </section>
      <section className="panel">
        <h2>Étudier</h2>
        <p className="muted">{MODES.apprendre.text}</p>
        <a className="btn primary" href={`#/etudier/${list.id}/apprendre`}>Apprendre</a>
        <ul className="modes">
          {others.map((m) => <li key={m}><a href={`#/etudier/${list.id}/${m}`}><b>{MODES[m].name}</b><span className="muted">{MODES[m].text}</span><Icon name="chevron" /></a></li>)}
        </ul>
      </section>
      <section className="all">
        <h2>Cartes <span className="muted">{list.cards.length}</span></h2>
        <ul className="cards">{list.cards.map((c) => <CardRow key={c.id} card={c} />)}</ul>
        <div className="danger">
          {asking ? <><b role="status">{failed ? 'Suppression impossible. Vérifie le réseau.' : 'Supprimer la liste et sa progression, pour de bon ?'}</b><div className="actions"><button autoFocus onClick={() => { setAsking(false); setFailed(false) }}>Garder</button><button className="bad" onClick={() => onRemove().catch(() => setFailed(true))}>Supprimer</button></div></>
            : <button className="link" onClick={() => setAsking(true)}><Icon name="trash" />Supprimer la liste</button>}
        </div>
      </section>
    </main>
  )
}

const blank = (): Row => ({ id: crypto.randomUUID(), term: '', definition: '' })
function Editor({ list, draftKey, onSave }: { list?: List; draftKey: string; onSave: (l: { id: string; title: string; rows: Row[] }) => Promise<void> }) {
  const initial = { id: list?.id ?? crypto.randomUUID(), title: list?.title ?? '', rows: list?.cards.map(({ id, term, definition }) => ({ id, term, definition })) ?? [], text: '' }
  const [draft, setDraft] = useState<typeof initial>(() => JSON.parse(localStorage.getItem(draftKey) ?? 'null') ?? initial)
  const [forced, setForced] = useState<Sep | ''>('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  // Le brouillon survit à un retour arrière ou à un onglet fermé.
  const change = (part: Partial<typeof initial>) => {
    const next = { ...draft, ...part }
    localStorage.setItem(draftKey, JSON.stringify(next))
    setDraft(next)
    setMessage('')
  }
  const { title, rows, text } = draft
  const sep = forced || detect(text)
  const { rows: lines, pairs, skipped } = parse(text, sep)
  const pasted = () => pairs.map(([term, definition]) => ({ ...blank(), term, definition }))
  const setRow = (id: string, part: Partial<Row>) => change({ rows: rows.map((r) => (r.id === id ? { ...r, ...part } : r)) })

  const save = async (e: FormEvent) => {
    e.preventDefault()
    // Le texte encore dans la zone compte aussi : personne ne doit le perdre en enregistrant.
    const all = [...rows, ...pasted()].map((r) => ({ ...r, term: r.term.trim(), definition: r.definition.trim() })).filter((r) => r.term || r.definition)
    if (!title.trim()) return setMessage('Donne un titre à la liste.')
    if (!all.length) return setMessage('Ajoute au moins une carte.')
    const half = all.find((r) => !r.term || !r.definition)
    if (half) return setMessage(`Il manque un côté à la carte « ${(half.term || half.definition).slice(0, 40)} ».`)
    if (all.some((r) => r.term.length > 2000 || r.definition.length > 2000)) return setMessage('Une carte dépasse 2000 caractères. Coupe-la en deux.')
    if (skipped.length) return setMessage(`${plural(skipped.length, 'ligne')} du texte sans séparateur. Corrige ou efface avant d’enregistrer.`)
    setBusy(true)
    try {
      await onSave({ id: draft.id, title: title.trim(), rows: all })
      localStorage.removeItem(draftKey)
    } catch {
      setMessage('Enregistrement impossible. Ton brouillon est gardé, réessaie.')
      setBusy(false)
    }
  }
  const dirty = JSON.stringify({ ...draft, id: '' }) !== JSON.stringify({ ...initial, id: '' })
  const cancel = () => {
    if (dirty && !confirm('Abandonner les changements ?')) return
    localStorage.removeItem(draftKey)
    go(list ? `liste/${list.id}` : '')
  }
  const total = rows.filter((r) => r.term || r.definition).length + pairs.length
  const label = sep === 'lines' ? 'une ligne sur deux' : SEPARATORS[sep].label.toLowerCase()
  return (
    <form className="page editor" onSubmit={save}>
      <h1>{list ? 'Modifier la liste' : 'Nouvelle liste'}</h1>
      <label>Titre<input name="titre" value={title} onChange={(e) => change({ title: e.target.value })} maxLength={120} placeholder="Anglais, chapitre 4" autoComplete="off" autoFocus={!list} /></label>
      <section className="import">
        <label>Coller du texte<textarea name="texte" value={text} onChange={(e) => change({ text: e.target.value })} spellCheck={false}
          placeholder={'Une carte par ligne :\nchien - dog\nchat - cat\n\nUn tableau copié d’Excel ou de Sheets marche aussi.'} /></label>
        <label className="select"><span className="muted">Séparateur</span>
          <select name="separateur" value={forced} onChange={(e) => setForced(e.target.value as Sep | '')}>
            <option value="">Automatique{text.trim() && ` : ${label}`}</option>
            {Object.entries(SEPARATORS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
            <option value="lines">Une ligne sur deux</option>
          </select><Icon name="down" />
        </label>
        <div className="preview">
          <p aria-live="polite"><b>{pairs.length ? `${plural(pairs.length, 'carte reconnue', 'cartes reconnues')}.` : 'Aperçu.'}</b> <span className="muted">{skipped.length ? `${plural(skipped.length, 'ligne')} à corriger.` : pairs.length ? '' : 'Les cartes reconnues s’affichent ici.'}</span></p>
          {/* Au-delà de 50 lignes, seules celles à corriger restent affichées. */}
          <ul>{lines.map((l, i) => typeof l === 'string'
            ? <li key={i} className="miss"><span>{l}</span><b>Sans séparateur</b></li>
            : i < 50 && <li key={i}><span>{l[0]}</span><span className="muted">{l[1]}</span></li>)}</ul>
        </div>
        <div className="row">
          <button type="button" disabled={!pairs.length} onClick={() => change({ text: skipped.join('\n'), rows: [...rows, ...pairs.map(([a, b]) => ({ ...blank(), term: b, definition: a }))] })}>Inverser<span className="wide"> et ajouter</span></button>
          <button type="button" disabled={!pairs.length} onClick={() => change({ text: skipped.join('\n'), rows: [...rows, ...pasted()] })}>Ajouter<span className="wide"> à la liste</span></button>
        </div>
      </section>
      <section>
        <h2>Cartes de la liste</h2>
        <ol className="rows">
          {rows.map((r, i) => (
            <li key={r.id}>
              <textarea rows={1} value={r.term} onChange={(e) => setRow(r.id, { term: e.target.value })} aria-label={`Terme ${i + 1}`} placeholder="Terme" />
              <textarea rows={1} value={r.definition} onChange={(e) => setRow(r.id, { definition: e.target.value })} aria-label={`Définition ${i + 1}`} placeholder="Définition" />
              <button type="button" className="ghost square" aria-label={`Retirer la carte ${i + 1}`} onClick={() => change({ rows: rows.filter((x) => x.id !== r.id) })}><Icon name="close" /></button>
            </li>
          ))}
        </ol>
        <button type="button" className="link" onClick={() => change({ rows: [...rows, blank()] })}>Ajouter une carte à la main</button>
      </section>
      <footer className="foot">
        <div className={message || skipped.length ? 'error' : 'muted'}><span role="alert">{message}</span>{!message && <span>{plural(total, 'carte')}{skipped.length > 0 && `. Corrige ${skipped.length > 1 ? `les ${skipped.length} lignes` : 'la ligne'} sans séparateur.`}</span>}</div>
        <div className="actions"><button type="button" onClick={cancel}>Annuler</button><button className="primary" disabled={busy}>{list ? 'Enregistrer' : 'Créer la liste'}</button></div>
      </footer>
    </form>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>)
