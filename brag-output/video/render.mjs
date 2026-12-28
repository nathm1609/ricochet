// Filme la vraie app image par image dans Chrome, compose le son, puis encode. macOS seulement.
//   node brag-output/video/render.mjs            rendu complet
//   node brag-output/video/render.mjs 2.8 7 11   images fixes à ces secondes, pour relire
import { spawn, execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join, extname } from 'node:path'
import { grade } from '../../src/core.ts'

const HERE = import.meta.dirname, ROOT = join(HERE, '../..'), OUT = join(HERE, '..'), FPS = 30, D = 21.6, POSTER = 20.9, N = Math.round(D * FPS)
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const tmp = mkdtempSync(join(tmpdir(), 'ricochet-')), frames = join(tmp, 'img'); mkdirSync(frames)
const stills = process.argv.slice(2).map(Number)
// Sans variables Supabase : la vidéo ne touche que le mode essai.
execFileSync(join(ROOT, 'node_modules/.bin/vite'), ['build', '--outDir', join(tmp, 'app'), '--logLevel', 'error'], { cwd: ROOT, env: { ...process.env, VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' } })
const css = readdirSync(join(tmp, 'app/assets')).find((f) => f.endsWith('.css'))

// Listes d’exemple, avec un passé de révisions plausible.
const day = 864e5, now = Date.now()
const list = (title, n, seen, pairs) => ({ id: title, title, updated_at: new Date().toISOString(), cards: Array.from({ length: n }, (_, i) => {
  const [term, definition] = pairs?.[i] ?? ['t' + i, 'd' + i], c = { id: title + i, term, definition, fsrs: null }
  const k = seen[i % seen.length]; let t = now - [0, 2.2, 13, 46, 161][k] * day
  for (let j = 0; j < k && t <= now; j++) { c.fsrs = JSON.parse(JSON.stringify(grade(c, true, new Date(t)))); t = +new Date(c.fsrs.due) + day / 50 }
  const shift = [-1, 1, 4, 18][i % 6]; if (k && shift) c.fsrs.due = new Date(now + shift * day).toISOString()
  return c
}) })
const nl = [['worden', 'devenir'], ['begrijpen', 'comprendre'], ['zoeken', 'chercher'], ['blijven', 'rester'], ['schrijven', 'écrire'], ['luisteren', 'écouter'], ['geloven', 'croire'], ['kiezen', 'choisir']]
const lists = [list('Néerlandais, verbes de base', 40, [1, 2, 3, 1, 2, 4], nl), list('Anglais, chapitre 4', 48, [2, 3, 4, 1, 3]), list('Dates du XIXe siècle', 30, [3, 4, 2, 4])]
const study = list('Verbes', 8, [2, 1, 2, 3], nl); for (const c of study.cards) c.fsrs.due = new Date(now - day).toISOString()

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0]
  try {
    const b = u === '/video.html' ? readFileSync(join(HERE, 'video.html'), 'utf8').replace('<!--CSS-->', `<link rel="stylesheet" href="/assets/${css}">`)
      : u === '/audio.js' ? readFileSync(join(HERE, 'audio.js')) : readFileSync(join(tmp, 'app', u === '/' ? 'index.html' : u))
    r.setHeader('content-type', types[extname(u)] ?? (u === '/' ? 'text/html' : 'application/octet-stream')); r.end(b)
  } catch { r.statusCode = 404; r.end() }
})
await new Promise((r) => srv.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${srv.address().port}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function browser(work) {
  const ch = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + mkdtempSync(join(tmp, 'p-')), '--no-first-run', '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank'])
  const url = await new Promise((r) => { let b = ''; ch.stderr.on('data', (d) => { b += d; const m = b.match(/ws:\/\/\S+/); if (m) r(m[0]) }) })
  const page = (await (await fetch(`http://127.0.0.1:${new URL(url).port}/json`)).json()).find((x) => x.type === 'page')
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r))
  let n = 0; const wait = new Map()
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) wait.get(m.id)(m.result ?? m) }
  const cdp = (method, params = {}) => new Promise((r) => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })) })
  const js = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value }
  try { return await work(cdp, js) } finally { ws.close(); ch.kill() }
}
const load = async (cdp, js) => {
  await cdp('Page.enable'); await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] })
  // Hasard fixé : les tranches rendues en parallèle doivent montrer les mêmes cartes.
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'let s=11;Math.random=()=>(s=s*16807%2147483647)/2147483647' })
  await cdp('Page.navigate', { url: BASE + '/video.html' }); await sleep(500)
  const frame = (id, data, hash, ready) => js(`(async()=>{localStorage.clear();localStorage.setItem('ricochet:essai',${JSON.stringify(JSON.stringify(data))});const f=document.getElementById('${id}');f.src='/${'?' + id}#${hash}';await new Promise(r=>f.onload=r);
    for(let i=0;i<200&&!f.contentDocument.querySelector('${ready}');i++)await new Promise(r=>setTimeout(r,20));await f.contentDocument.fonts.ready;
    const st=f.contentDocument.createElement('style');st.textContent='*{caret-color:transparent!important}.top>.muted{visibility:hidden}';f.contentDocument.head.append(st)})()`)
  await frame('C', lists, '/', '.lists'); await frame('B', [study], '/etudier/Verbes/ecrire', '.answer'); await frame('A', [], '/editer/nouvelle', '[name=texte]')
  await js(`window.CARDS=${JSON.stringify(study.cards)};(async()=>{const d=document.getElementById('A').contentDocument;type(d,'[name=titre]','Néerlandais, verbes de base');d.defaultView.scrollTo(0,214);await document.fonts.ready;await Promise.all([400,500,600].map(w=>document.fonts.load(w+' 40px "Instrument Sans Variable"')))})()`)
  await js('step(0)'); await sleep(150)
}
const snap = async (cdp, file) => writeFileSync(file, Buffer.from((await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 95 })).data, 'base64'))

try {
  if (stills.length) {
    await browser(async (cdp, js) => { await load(cdp, js); for (let i = 0; i < N; i++) { await js(`step(${i / FPS})`); const s = stills.find((s) => Math.round(s * FPS) === i); if (s !== undefined) { mkdirSync(join(OUT, 'work'), { recursive: true }); await snap(cdp, join(OUT, 'work', `${String(i).padStart(4, '0')}.jpg`)) } } })
  } else {
    // Quatre tranches en parallèle ; chacune rejoue le début sans l’enregistrer.
    const P = 4, part = (k) => browser(async (cdp, js) => { await load(cdp, js); for (let i = 0; i < Math.ceil(N * (k + 1) / P); i++) { await js(`step(${i / FPS})`); if (i >= Math.ceil(N * k / P)) await snap(cdp, join(frames, String(i).padStart(4, '0') + '.jpg')) } })
    const sound = browser(async (cdp, js) => {
      await cdp('Page.navigate', { url: BASE + '/video.html' }); await sleep(500)
      const b64 = await js(`(async()=>{await new Promise(r=>{const s=document.createElement('script');s.src='/audio.js';s.onload=r;document.head.append(s)});const b=await score(window.EVENTS,${D}),L=b.getChannelData(0),R=b.getChannelData(1);let p=0;for(let i=0;i<L.length;i++)p=Math.max(p,Math.abs(L[i]),Math.abs(R[i]));const g=.84/p,o=new Int16Array(L.length*2);for(let i=0;i<L.length;i++){o[2*i]=L[i]*g*32767;o[2*i+1]=R[i]*g*32767}const u=new Uint8Array(o.buffer);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)})()`)
      const pcm = Buffer.from(b64, 'base64'), h = Buffer.alloc(44)
      h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40)
      writeFileSync(join(tmp, 'son.wav'), Buffer.concat([h, pcm]))
    })
    const swift = new Promise((r, j) => spawn('swiftc', ['-O', '-suppress-warnings', join(HERE, 'encode.swift'), '-o', join(tmp, 'encode')], { stdio: 'inherit' }).on('exit', (c) => (c ? j(Error('swiftc')) : r())))
    await Promise.all([...Array.from({ length: P }, (_, k) => part(k)), sound, swift])
    // L’affiche remplace la première image : c’est elle que les sites prennent comme vignette.
    copyFileSync(join(frames, String(Math.round(POSTER * FPS)).padStart(4, '0') + '.jpg'), join(OUT, 'brag.jpg')); copyFileSync(join(OUT, 'brag.jpg'), join(frames, '0000.jpg'))
    console.log(execFileSync(join(tmp, 'encode'), [frames, join(tmp, 'son.wav'), join(tmp, 'brag.mp4')]).toString().trim()); copyFileSync(join(tmp, 'brag.mp4'), join(OUT, 'brag.mp4'))
  }
} finally { srv.close(); await sleep(300); rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) }
