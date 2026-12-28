import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b'
const S = '10000000-0000-4000-8000-000000000001', C1 = '20000000-0000-4000-8000-000000000001', C2 = '20000000-0000-4000-8000-000000000002'

test('base : chacun ne voit et ne modifie que ses listes', async () => {
  const db = new PGlite()
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    insert into auth.users values ('${A}'), ('${B}');`)
  await db.exec(readFileSync('supabase/migrations/0001_init.sql', 'utf8'))
  const as = (id: string) => db.exec(`reset role; select set_config('app.uid', '${id}', false); set role authenticated;`)
  const save = (id: string, title: string, cards: object[]) => db.query('select public.save_set($1, $2, $3::jsonb)', [id, title, JSON.stringify(cards)])
  const cards = async () => (await db.query<any>('select * from public.cards order by position')).rows

  await as(A)
  await save(S, 'Anglais', [{ id: C1, term: 'chien', definition: 'dog' }, { id: C2, term: 'chat', definition: 'cat' }])
  await db.query(`update public.cards set fsrs = '{"stability": 5}' where id = $1`, [C1])
  await save(S, 'Anglais 2', [{ id: C1, term: 'chien', definition: 'a dog' }])
  const rows = await cards()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].definition, 'a dog')
  assert.equal(rows[0].fsrs.stability, 5, 'modifier garde la progression')
  await assert.rejects(save(S, '  ', []), 'titre vide refusé')
  assert.equal((await cards()).length, 1, 'un échec ne supprime rien')

  await as(B)
  assert.equal((await cards()).length, 0)
  await assert.rejects(save(S, 'Volée', []))
  await assert.rejects(db.query(`insert into public.cards (id, set_id, position, term, definition) values ($1, $2, 1, 'x', 'y')`, [C2, S]))
  assert.equal((await db.query('delete from public.sets')).affectedRows, 0)

  await db.exec('reset role; set role anon')
  await assert.rejects(db.query('select * from public.sets'))
  await assert.rejects(save(S, 'x', []))

  await as(A)
  assert.equal((await cards()).length, 1)
  await db.query('delete from public.sets where id = $1', [S])
  assert.equal((await cards()).length, 0)
})
