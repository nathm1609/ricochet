import { createClient, type User } from '@supabase/supabase-js'
import type { CardInput } from 'ts-fsrs'
import type { List, Row } from './core.ts'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const supabase = url && key ? createClient(url, key) : null

export const nameOf = (u: User) => String(u.user_metadata.name || u.email?.split('@')[0] || '')

export interface Store {
  load(): Promise<List[]>
  save(list: { id: string; title: string; rows: Row[] }): Promise<void>
  remove(id: string): Promise<void>
  grade(cardId: string, fsrs: CardInput): Promise<void>
}

const read = <T>(k: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? '') as T
  } catch {
    return fallback
  }
}

function cloud(userId: string): Store {
  const db = supabase!
  // Les réponses non envoyées (réseau coupé) attendent ici et repartent au prochain essai.
  const pendingKey = `ricochet:attente:${userId}`
  const pending = () => read<Record<string, CardInput>>(pendingKey, {})
  async function flush() {
    for (const [id, fsrs] of Object.entries(pending())) {
      const { error } = await db.from('cards').update({ fsrs }).eq('id', id)
      if (error) throw error
      const left = pending()
      // une réponse plus récente a pu arriver pendant l'envoi
      if (JSON.stringify(left[id]) === JSON.stringify(fsrs)) delete left[id]
      localStorage.setItem(pendingKey, JSON.stringify(left))
    }
  }
  return {
    async load() {
      await flush()
      // shortcut: charge tout d'un coup (1000 listes au plus), à paginer si la bibliothèque devient énorme.
      const { data, error } = await db
        .from('sets')
        .select('id, title, updated_at, cards(id, term, definition, fsrs, position)')
        .order('updated_at', { ascending: false })
        .order('position', { referencedTable: 'cards' })
      if (error) throw error
      return data as List[]
    },
    async save({ id, title, rows }) {
      const { error } = await db.rpc('save_set', { p_id: id, p_title: title, p_cards: rows })
      if (error) throw error
    },
    async remove(id) {
      const { error } = await db.from('sets').delete().eq('id', id)
      if (error) throw error
    },
    async grade(cardId, fsrs) {
      localStorage.setItem(pendingKey, JSON.stringify({ ...pending(), [cardId]: fsrs }))
      await flush()
    },
  }
}

// Mode essai, sans Supabase : tout reste dans ce navigateur.
function local(): Store {
  const k = 'ricochet:essai'
  const all = () => read<List[]>(k, [])
  const put = (l: List[]) => localStorage.setItem(k, JSON.stringify(l))
  return {
    async load() {
      return all()
    },
    async save({ id, title, rows }) {
      const old = all().find((l) => l.id === id)
      const cards = rows.map((r) => ({ ...r, fsrs: old?.cards.find((c) => c.id === r.id)?.fsrs ?? null }))
      put([{ id, title, updated_at: new Date().toISOString(), cards }, ...all().filter((l) => l.id !== id)])
    },
    async remove(id) {
      put(all().filter((l) => l.id !== id))
    },
    async grade(cardId, fsrs) {
      put(all().map((l) => ({ ...l, cards: l.cards.map((c) => (c.id === cardId ? { ...c, fsrs } : c)) })))
    },
  }
}

export const openStore = (userId: string | null): Store => (userId ? cloud(userId) : local())
