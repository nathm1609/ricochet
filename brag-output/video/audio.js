// Musique et effets originaux, synthétisés en ré majeur, 100 à la minute. Renvoie un tampon stéréo.
async function score(events, D) {
  const c = new OfflineAudioContext(2, 48000 * D, 48000), f = (m) => 440 * 2 ** ((m - 69) / 12)
  const main = c.createDynamicsCompressor(); main.threshold.value = -16; main.ratio.value = 3
  const vol = c.createGain(); vol.gain.setValueAtTime(.0001, 0); vol.gain.linearRampToValueAtTime(.85, .3); vol.gain.setValueAtTime(.85, D - 1.4); vol.gain.linearRampToValueAtTime(0, D - .03)
  main.connect(vol).connect(c.destination)
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const imp = c.createBuffer(2, 48000 * 2.4, 48000); for (const ch of [0, 1]) { const d = imp.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (rnd() * 2 - 1) * (1 - i / d.length) ** 3.2 }
  const rev = c.createConvolver(); rev.buffer = imp; const wet = c.createGain(); wet.gain.value = .3; rev.connect(wet).connect(main)
  const tone = (t, m, dur, g, type = 'sine', pan = 0, atk = .005, cut = 9000, send = .5) => {
    const o = c.createOscillator(), e = c.createGain(), l = c.createBiquadFilter(), p = c.createStereoPanner(), s = c.createGain()
    o.type = type; o.frequency.value = f(m); l.frequency.value = cut; p.pan.value = pan; s.gain.value = send
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + atk); e.gain.exponentialRampToValueAtTime(.0001, t + dur)
    o.connect(l).connect(e).connect(p); p.connect(main); p.connect(s).connect(rev); o.start(t); o.stop(t + dur + .05); return o
  }
  const drop = (t, m, i) => { const o = tone(t, m, .5, .3, 'sine', -.5 + i * .33, .003, 9000, 1); o.frequency.setValueAtTime(f(m - 9), t); o.frequency.exponentialRampToValueAtTime(f(m), t + .07); tone(t, m + 12, .25, .05, 'sine', 0, .003, 9000, 1) }
  const noise = (t, dur, g, fr, q = 1) => { const b = c.createBuffer(1, 48000 * dur, 48000), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (rnd() * 2 - 1) * (1 - i / d.length) ** 4; const s = c.createBufferSource(), l = c.createBiquadFilter(), e = c.createGain(); s.buffer = b; l.type = 'bandpass'; l.frequency.value = fr; l.Q.value = q; e.gain.value = g; s.connect(l).connect(e).connect(main); s.start(t) }
  const B = .6, chords = [[50, 57, 62, 66], [47, 54, 62, 66], [43, 55, 59, 62], [45, 52, 61, 64]]
  for (let bar = 0; bar * 4 * B < D - 1; bar++) {
    const t = bar * 4 * B, ch = bar * 4 * B >= D - 2.5 ? chords[0] : chords[bar % 4], full = t >= 2.4 && t < D - 2.5
    ch.forEach((m, i) => tone(t, m, 3.4, .055, 'triangle', (i - 1.5) * .3, .5, 900))
    tone(t, ch[0] - 12 + (ch[0] < 45 ? 12 : 0), 1.6, .17, 'sine', 0, .02, 500, .1)
    if (!full) continue
    ;[0, 1, 2, 3, 4, 5, 6, 7].forEach((s) => { const m = ch[1 + [0, 2, 1, 2, 0, 2, 1, 2][s] % 3] + 12; tone(t + s * B / 2, m, .7, s % 2 ? .05 : .08, 'triangle', s % 2 ? .35 : -.35, .004, 2600, .7) })
    for (let b = 0; b < 4; b++) { const k = tone(t + b * B, 38, .22, .26, 'sine', 0, .003, 400, 0); k.frequency.setValueAtTime(120, t + b * B); k.frequency.exponentialRampToValueAtTime(44, t + b * B + .1); noise(t + b * B + B / 2, .06, .05, 6500) }
  }
  ;[[.6, 74], [.9, 76], [1.5, 78], [2.4, 81], [18, 74], [18.3, 76], [18.9, 78], [19.8, 86]].forEach(([t, m], i) => drop(t, m, i % 4))
  for (const [t, k] of events) { if (k === 'touche') noise(t, .035, .16, 1900, 2); if (k === 'ligne') tone(t, [62, 64, 66, 69, 71, 74, 76, 78][Math.round((t - 4.5) / .3)] , .18, .06, 'sine', .2, .004); if (k === 'juste') { tone(t, 78, .5, .13, 'sine', .1); tone(t + .1, 81, .8, .13, 'sine', .1) } }
  return c.startRendering()
}
