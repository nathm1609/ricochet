import { test } from 'node:test'
import assert from 'node:assert/strict'
import { check, choices, detect, grade, isDue, landings, level, parse, pick, progress, type Card } from './core.ts'

const c = (id: string, term = id, definition = 'd' + id): Card => ({ id, term, definition, fsrs: null })
const auto = (t: string) => parse(t, detect(t))
const day = 864e5

test('import : séparateurs détectés', () => {
  assert.deepEqual(auto('chien\tdog\nchat\tcat, kitty').pairs, [['chien', 'dog'], ['chat', 'cat, kitty']])
  assert.deepEqual(auto('1. chien - dog\n2. arc-en-ciel - rainbow').pairs, [['chien', 'dog'], ['arc-en-ciel', 'rainbow']])
  assert.deepEqual(auto('chien : dog\nmidi : 12:00').pairs[1], ['midi', '12:00'])
  assert.deepEqual(auto('chien,dog;chat,cat').pairs, [['chien', 'dog'], ['chat', 'cat']])
  assert.deepEqual(auto('a = b\nseul').skipped, ['seul'])
  assert.deepEqual(parse('chien\ndog\nchat', 'lines'), { rows: [['chien', 'dog'], 'chat'], pairs: [['chien', 'dog']], skipped: ['chat'] })
  assert.deepEqual(auto('a = b\nseul\nc = d').rows, [['a', 'b'], 'seul', ['c', 'd']])
  assert.deepEqual(auto('').pairs, [])
})

test('réponses écrites', () => {
  assert.equal(check('  Le Chien ', 'le chien'), 'exact')
  assert.equal(check('ete', 'été'), 'close')
  assert.equal(check('rainbo', 'rainbow'), 'close')
  assert.equal(check('dog', 'dogs'), 'wrong')
  assert.equal(check('kitty', 'cat / kitty'), 'exact')
  assert.equal(check('chat', 'chat (animal)'), 'exact')
  assert.equal(check('1914', '1915'), 'wrong')
  assert.equal(check('5', '-5'), 'wrong')
  assert.equal(check('C', 'C++'), 'wrong')
  assert.equal(check('poison', 'poisson', ['poison']), 'wrong')
  assert.equal(check('か', 'が'), 'wrong')
  assert.equal(check('학교', '학교'), 'exact')
  assert.equal(check('', 'x'), 'wrong')
})

test('mémoire : les rebonds montent avec le temps, pas en répétant le même jour', () => {
  let now = new Date('2027-01-01T10:00:00')
  const card = c('1')
  card.fsrs = grade(card, true, now)
  const first = card.fsrs.stability
  assert.ok(level(card) >= 1 && !isDue(card, now))
  card.fsrs = JSON.parse(JSON.stringify(grade(card, true, now)))
  assert.ok(card.fsrs!.stability < first * 1.1, 'répéter le même jour ne gonfle pas')
  for (let i = 0; i < 5; i++) {
    now = new Date(+new Date(card.fsrs!.due) + day / 100)
    assert.ok(isDue(card, now))
    card.fsrs = grade(card, true, now)
  }
  assert.equal(level(card), 4)
  assert.equal(progress([card, c('2')]), 50)
  const before = card.fsrs!.stability
  assert.ok(grade(card, false, now).stability < before)
  assert.equal(progress([]), 0)
})

test('sélection et choix', () => {
  const now = new Date('2027-01-01T10:00:00')
  const done = { ...c('a'), fsrs: grade(c('a'), true, now) }
  assert.deepEqual(pick([done, c('b')], 9, false, now).map((x) => x.id), ['b'])
  assert.equal(pick([done, c('b')], 9, true, now).length, 2)
  const o = choices(c('1', 'x', 'un'), [c('1', 'x', 'un'), c('2', 'y', 'Un'), c('3', 'z', 'deux')], 'definition')
  assert.deepEqual(o.sort(), ['deux', 'un'])
})

test('prochains retours, en jours de calendrier', () => {
  const now = new Date('2027-01-01T23:00:00')
  const due = (d: string): Card => ({ ...c(d), fsrs: { ...grade(c(d), true, now), due: new Date(d) } })
  const cards = ['2026-12-20T10:00', '2027-01-01T23:30', '2027-01-02T01:00', '2027-01-08T23:00', '2027-01-09T00:00', '2027-01-31T23:00', '2027-02-01T00:00'].map(due)
  assert.deepEqual(landings([...cards, c('nouvelle')], now), [2, 1, 1, 2, 1])
})
