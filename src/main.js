import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import Lenis from 'lenis'
import { createCrowd } from './crowd.js'
import { createReel } from './reels.js'
import { createJourney } from './journey.js'
import { createGate } from './gate.js'
import { createFinale } from './finale.js'

gsap.registerPlugin(ScrollTrigger, SplitText)
const $ = s => document.querySelector(s)
const $$ = s => [...document.querySelectorAll(s)]
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const mouse = matchMedia('(hover: hover) and (pointer: fine)').matches
const root = document.documentElement

// Text is measured and sampled below, so the font has to be in first (but never wait forever for it).
await Promise.race([
  Promise.all(['640', '700'].map(w => document.fonts.load(`${w} 100px "Mona Sans Variable"`))).catch(() => {}),
  new Promise(r => setTimeout(r, 2500)),
])

/* Smooth scroll */
const lenis = calm ? null : new Lenis({ lerp: .1, anchors: true })
if (lenis) {
  lenis.on('scroll', ScrollTrigger.update)
  gsap.ticker.add(time => lenis.raf(time * 1000))
  gsap.ticker.lagSmoothing(0)
}

/* Crowd and reels */
let open = false // nothing behind the opening screen is drawn, so the showreel gets the whole machine
const state = { p: 0, dive: 0, t: 0, intro: calm ? 1 : 0, mx: 9, my: 9, cx: 0, cy: 0, age: 9 }
const dotCanvas = $('#crowd')
const drawCrowd = createCrowd(dotCanvas)
const reels = $$('.reel').map(el => ({ el, ...createReel(el, { calm, mouse }) }))
const cover = $('#cover')
const journey = createJourney($('.story-stage'), calm)
const target = { x: 9, y: 9 }

const toClip = e => [(e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2]
addEventListener('pointermove', e => {
  const first = target.x === 9
  ;[target.x, target.y] = toClip(e)
  if (first) [state.mx, state.my] = [target.x, target.y]
})
addEventListener('pointerdown', e => {
  if (calm) return
  ;[state.cx, state.cy] = toClip(e)
  state.age = 0
})

gsap.ticker.add((time, delta) => {
  if (!open) return
  const dt = Math.min(delta, 50) / 1000
  if (!calm) state.t += dt
  state.age += dt
  // 9 means "no pointer yet": keep it far off-screen instead of easing across the crowd.
  if (target.x !== 9) {
    state.mx += (target.x - state.mx) * .12
    state.my += (target.y - state.my) * .12
  }
  reels.forEach(r => r.draw())
  const box = cover.getBoundingClientRect()
  document.body.classList.toggle('end', box.top < 0)
  // The dots are gone once the dive is done
  const dots = box.top > 0 && state.dive < 1
  dotCanvas.style.visibility = dots ? 'visible' : 'hidden'
  if (dots) drawCrowd?.(state)
  if (box.top > 0 && scrollY > innerHeight * .5) journey.draw(state.t)
})

/* Header: takes the colour of whatever is under it, steps aside while you scroll down */
const bar = $('.bar')
const themed = $$('main [data-theme]')
const theme = () => {
  const under = themed.find(el => { const b = el.getBoundingClientRect(); return b.top <= 30 && b.bottom > 30 })
  const next = under?.dataset.theme ?? (cover.getBoundingClientRect().top <= 30 ? 'light' : journey.state.flood > .5 ? 'hot' : journey.state.open > .85 && journey.state.close < .3 ? 'dark' : 'light')
  if (root.dataset.theme !== next) root.dataset.theme = next
}
gsap.ticker.add(theme)
let lastY = scrollY
addEventListener('scroll', () => {
  if (Math.abs(scrollY - lastY) < 6) return
  bar.classList.toggle('away', scrollY > lastY && scrollY > 80 && scrollY < ScrollTrigger.maxScroll(window) - 10)
  lastY = scrollY
}, { passive: true })

/* Timeline: every section is a clip, the playhead is the scroll position */
const track = $('.tl-track'), head = $('.tl-head'), codes = $('.tl-code'), playBtn = $('.tl-play')
const LENGTH = 90 // seconds the whole page takes when played
const code = s => [s / 60, s % 60, (s % 1) * 24].map(n => String(Math.floor(n)).padStart(2, '0')).join(':')
const clips = $$('main [data-clip]').map(el => {
  const a = document.createElement('a')
  a.href = '#' + el.id
  a.textContent = el.dataset.clip
  a.draggable = false
  track.append(a)
  return { el, a }
})
const max = () => ScrollTrigger.maxScroll(window)
const jump = y => (lenis ? lenis.scrollTo(y, { immediate: true }) : scrollTo(0, y))
function layClips() { clips.forEach(c => { c.a.style.flexGrow = c.el.offsetHeight }) }
function moveHead() {
  const f = max() ? scrollY / max() : 0
  head.style.transform = `translateX(${f * track.clientWidth}px)`
  codes.textContent = code(f * LENGTH)
  const x = f * track.clientWidth
  const on = clips.findLast(c => c.a.offsetLeft <= x + 1) ?? clips[0]
  clips.forEach(c => { if (c === on) c.a.setAttribute('aria-current', 'true'); else c.a.removeAttribute('aria-current') })
}
new ResizeObserver(() => { layClips(); moveHead() }).observe($('main'))
addEventListener('scroll', moveHead, { passive: true })

let drag = null
track.addEventListener('pointerdown', e => { drag = { x: e.clientX, moved: false }; e.preventDefault() })
addEventListener('pointermove', e => {
  if (!drag) return
  if (!drag.moved && Math.abs(e.clientX - drag.x) < 5) return
  drag.moved = true
  const b = track.getBoundingClientRect()
  jump(gsap.utils.clamp(0, 1, (e.clientX - b.left) / b.width) * max())
})
addEventListener('pointerup', () => { setTimeout(() => { drag = null }) })
addEventListener('pointercancel', () => { drag = null })
track.addEventListener('click', e => { if (drag?.moved) { e.preventDefault(); e.stopPropagation() } }, true)

const playing = on => {
  playBtn.classList.toggle('playing', on)
  playBtn.setAttribute('aria-label', on ? 'Pause the page' : 'Play the page')
}
if (lenis) {
  const stop = () => {
    if (!playBtn.classList.contains('playing')) return
    lenis.scrollTo(scrollY, { immediate: true })
    playing(false)
  }
  playBtn.addEventListener('click', () => {
    if (playBtn.classList.contains('playing')) return stop()
    const from = scrollY >= max() - 5 ? 0 : scrollY
    if (!from) jump(0)
    playing(true)
    lenis.scrollTo(max(), { duration: LENGTH * (1 - from / max()), easing: t => t, onComplete: () => playing(false) })
  })
  for (const e of ['wheel', 'touchstart', 'keydown']) addEventListener(e, ev => { if (!playBtn.contains(ev.target)) stop() }, { passive: true })
  addEventListener('pointerdown', e => { if (!playBtn.contains(e.target)) stop() })
} else playBtn.hidden = true

/* Hero */
const loops = $$('.card video')
// Three live <video> layers halve the frame rate on integrated graphics, so each one is drawn to a canvas once it plays
if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) loops.forEach(video => {
  const canvas = document.createElement('canvas')
  canvas.width = 396
  canvas.height = 704
  const ctx = canvas.getContext('2d', { alpha: false })
  const paint = () => {
    ctx.drawImage(video, 0, 0, 396, 704)
    if (!canvas.isConnected) { video.after(canvas); video.classList.add('drawn') }
    video.requestVideoFrameCallback(paint)
  }
  video.requestVideoFrameCallback(paint)
})
let cardsSeen = false
const playLoops = () => loops.forEach(v => { if (open && cardsSeen && !calm) v.play().catch(() => {}); else v.pause() })
new IntersectionObserver(([e]) => { cardsSeen = e.isIntersecting; playLoops() }).observe($('.cards'))

const h1 = SplitText.create('h1 .line > span', { type: 'chars', charsClass: 'char', aria: 'none' })
if (mouse && !calm) {
  // Letters widen near the pointer, cards lean towards it by depth
  const letters = h1.chars.map(el => ({ el, w: 100 }))
  const layers = $$('.card span').map((el, i) => ({ depth: [26, 16, 9][i], x: gsap.quickSetter(el, 'x', 'px'), y: gsap.quickSetter(el, 'y', 'px') }))
  gsap.ticker.add(() => {
    if (scrollY > innerHeight || state.mx === 9) return
    layers.forEach(l => { l.x(-state.mx * l.depth); l.y(state.my * l.depth) })
    const x = (state.mx + 1) / 2 * innerWidth, y = (1 - state.my) / 2 * innerHeight
    const boxes = letters.map(l => l.el.getBoundingClientRect())
    letters.forEach((l, i) => {
      const b = boxes[i]
      const d = Math.hypot(b.left + b.width / 2 - x, (b.top + b.height / 2 - y) * 1.3) / innerWidth
      const want = 100 + 25 * Math.max(0, 1 - d * 6)
      if (Math.abs(want - l.w) < .1) return
      l.w += (want - l.w) * .14
      l.el.style.setProperty('--w', l.w.toFixed(1))
    })
  })
}

/* Opening: the hero waits, already in its starting position, until the gate opens */
{
  const entrance = calm ? null : gsap.timeline({ paused: true, defaults: { ease: 'expo.out' } })
    .to(state, { intro: 1, duration: 1.8 })
    .from(h1.chars, { yPercent: 115, duration: 1.2, stagger: .02 }, '<')
    .from('.card', { yPercent: 45, clipPath: 'inset(100% 0 0 0)', duration: 1.4, stagger: .1, clearProps: 'clipPath' }, '<')
    .from('.hero-copy > *', { y: 24, autoAlpha: 0, duration: 1, stagger: .08 }, '<.3')
  lenis?.stop()
  createGate($('.gate'), {
    calm,
    onOpen: () => {
      open = true
      lenis?.start()
      playLoops()
      entrance?.play()
    },
  })
}

/* Idea: one timeline unit is one screen of scroll */
const swap = (tl, items, first, hold) => items.forEach((el, i) => {
  if (i || first) tl.fromTo(el, { autoAlpha: 0, y: calm ? 0 : 60 }, { autoAlpha: 1, y: 0, duration: .25 }, i + first)
  if (i < items.length - 1) tl.to(el, { autoAlpha: 0, y: calm ? 0 : -60, duration: .2 }, i + first + hold)
})
{
  const [notice, curious, click, back] = ['.first', '.curious', '.click', '.back'].map($)
  const j = journey.state
  const tl = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: { trigger: '.story', start: 'top bottom', end: 'bottom bottom', scrub: calm ? true : .5 },
  })
  const enter = (el, at) => tl.fromTo(el, { autoAlpha: 0, scale: calm ? 1 : .86 }, { autoAlpha: 1, scale: 1, duration: .3, ease: 'power2.out' }, at)
  tl.to(state, { p: 1, duration: .55 }, .6)
    .fromTo(notice, { autoAlpha: 0, y: calm ? 0 : 60 }, { autoAlpha: 1, y: 0, duration: .25 }, .95)
    .to(notice, { autoAlpha: 0, x: calm ? 0 : -120, duration: .25 }, 1.6)
    .to(state, { dive: 1, duration: .85, ease: 'power1.in' }, 1.6)
    .to(j, { open: 1, duration: .5, ease: 'power2.in' }, 2.05)
    .to(j, { drift: 1, duration: 1.7 }, 2.05)
    .fromTo(curious, { autoAlpha: 0, y: calm ? 0 : 60 }, { autoAlpha: 1, y: 0, duration: .3, ease: 'power2.out' }, 2.45)
    .to(j, { narrow: 1, duration: .75, ease: 'power2.inOut' }, 2.95)
    .to(j, { close: 1, duration: .5, ease: 'power3.inOut' }, 4)
    .set(click, { autoAlpha: 1 }, 4)
  tl.to(j, { press: 1, duration: .12, ease: 'power2.out' }, 4.6)
    .to(j, { press: 0, duration: .08 }, 4.72)
    .to(j, { flood: 1, duration: .65, ease: 'power3.in' }, 4.76)
    .to(j, { orbit: 1, duration: .6, ease: 'power2.out' }, 5.3)
    .to(j, { turn: 1, duration: 1.9 }, 5.3)
  enter(back, 5.4)
  tl.set({}, {}, 7.2)
}

createFinale($('.contact'), { calm, mouse })

/* Scrolling through a pinned reel wipes raw into final */
reels.forEach(({ el, set }) => {
  const wipe = gsap.utils.pipe(gsap.utils.clamp(.12, .8), gsap.utils.mapRange(.12, .8, 1, 0))
  ScrollTrigger.create({
    trigger: el, start: 'top top', end: () => '+=' + innerHeight * 1.2,
    onUpdate: t => set(wipe(t.progress)),
  })
})

/* Process: the same nine clips get scattered, sorted, cut together, then exported */
{
  // left, top, width, height in % of the board, then rotation
  const tall = 23.7
  const scatter = [[6, 8, -14], [24, 36, 9], [10, 64, 20], [40, 5, 6], [46, 46, -18], [62, 20, 14], [80, 8, -8], [68, 62, -12], [86, 46, 17]]
    .map(([x, y, r]) => [x, y, 11, tall * 1.1, r])
  const sorted = [5, 24, 43, 62, 81, 14.5, 33.5, 52.5, 71.5].map((x, i) => [x, i < 5 ? 12 : 52, 14, 33, 0])
  const cut = [[0, 30], [32, 22], [56, 40], [8, 18], [28, 38], [68, 24], [0, 46], [48, 20], [70, 28]].map(([x, w], i) => [x, 22 + Math.floor(i / 3) * 20, w, 16, 0])
  const formats = [[4, 19, 26, 61.6], [35, 46, 26, 34.6], [66, 56.6, 32, 24]]
  const exported = scatter.map((_, i) => [...formats[i % 3], 0])
  const pose = ([l, t, w, h, r]) => ({ left: l + '%', top: t + '%', width: w + '%', height: h + '%', rotation: r })

  const els = $$('.clip')
  els.forEach((el, i) => gsap.set(el, { ...pose(scatter[i]), filter: 'grayscale(1)' }))
  const tl = gsap.timeline({
    defaults: { ease: 'power2.inOut' },
    scrollTrigger: { trigger: '.process', start: 'top top', end: 'bottom bottom', scrub: calm ? true : .6 },
  })
  ;[sorted, cut, exported].forEach((poses, s) => els.forEach((el, i) => {
    tl.to(el, { ...pose(poses[i]), ...(s === 1 && { filter: 'grayscale(0)' }), duration: .5 }, s + .55 + i * .018)
  }))
  tl.to('.needle', { opacity: 1, duration: .1 }, 1.95)
    .fromTo('.needle', { left: '0%' }, { left: '96%', duration: .65, ease: 'none' }, 1.95)
    .to('.needle', { opacity: 0, duration: .1 }, 2.52)
    .to('.ratio', { opacity: 1, duration: .15, stagger: .05 }, 3.1)
  swap(tl, $$('.step'), 0, .6)
  tl.set({}, {}, 3.7)
}

/* Everything below only runs when motion is welcome */
if (!calm) {
  const scrub = (trigger, start = 'top bottom', end = 'bottom top') => ({ trigger, start, end, scrub: true })

  // Hero leaves in layers
  gsap.utils.toArray('.card').forEach((el, i) => gsap.to(el, { y: () => -innerHeight * [.42, .26, .12][i], ease: 'none', scrollTrigger: scrub('.hero', 'top top') }))
  gsap.to('h1 .line:first-child', { xPercent: -7, ease: 'none', scrollTrigger: scrub('.hero', 'top top') })
  gsap.to('h1 .line:last-child', { xPercent: 9, ease: 'none', scrollTrigger: scrub('.hero', 'top top') })

  // The dark chapter opens like a window
  gsap.fromTo('.manifesto', { clipPath: 'inset(0% 9% 0% 9% round 40px)' }, { clipPath: 'inset(0% 0% 0% 0% round 0px)', ease: 'none', scrollTrigger: scrub('.manifesto', 'top bottom', 'top 45%') })
  gsap.from(SplitText.create('.manifesto p', { type: 'words' }).words, {
    opacity: .14, stagger: .1, ease: 'none', scrollTrigger: scrub('.manifesto p', 'top 75%', 'bottom 45%'),
  })

  const rise = (el, vars = {}) => {
    const split = SplitText.create(el, { type: 'words', mask: 'words', wordsClass: 'w' })
    gsap.from(split.words, { yPercent: 110, duration: 1.2, ease: 'expo.out', stagger: .06, scrollTrigger: { trigger: el, start: 'top 85%' }, ...vars })
  }
  ;['.work h2', '.services > h2'].forEach(s => rise($(s)))

  reels.forEach(({ el, state: reel }) => {
    gsap.to(reel, { dots: 1, ease: 'none', scrollTrigger: scrub(el, 'top 75%', 'top 5%') })
    gsap.from(el.querySelector('.frame'), { scale: .7, rotationX: 38, transformOrigin: '50% 100%', ease: 'none', scrollTrigger: scrub(el, 'top bottom', 'top top') })
    gsap.from(el.querySelector('.raw'), { x: '-14vw', ease: 'none', scrollTrigger: scrub(el, 'top bottom', 'top top') })
    gsap.from(el.querySelector('.final'), { x: '14vw', ease: 'none', scrollTrigger: scrub(el, 'top bottom', 'top top') })
    // Sinks back while the next section slides over it
    gsap.to(el.querySelector('.stage-in'), { scale: .86, opacity: .25, ease: 'none', scrollTrigger: { trigger: el, start: () => 'bottom ' + innerHeight * 2, end: 'bottom bottom', scrub: true } })
  })

  const strips = scrub('.strips')
  gsap.fromTo('.s1', { x: '4vw' }, { x: '-34vw', ease: 'none', scrollTrigger: { ...strips, scrub: .4 } })
  gsap.fromTo('.s2', { x: '-14vw' }, { x: '24vw', ease: 'none', scrollTrigger: { ...strips, scrub: .4 } })
  gsap.from('.strip', { rotation: i => (i ? -4 : 4), ease: 'none', scrollTrigger: scrub('.strips', 'top bottom', 'center center') })

  $$('.services li').forEach(li => gsap.from(li.children, {
    y: 60, autoAlpha: 0, duration: 1, ease: 'expo.out', stagger: .08,
    scrollTrigger: { trigger: li, start: 'top 94%' },
  }))
  gsap.from('.board', { yPercent: 25, ease: 'none', scrollTrigger: scrub('.process', 'top bottom', 'top top') })
}

/* Service rows fill from the side the pointer came in, and drain out the side it left */
$$('.services li').forEach(li => {
  const side = e => {
    const b = li.getBoundingClientRect()
    li.style.setProperty('--from', e.clientY < b.top + b.height / 2 ? '0%' : '100%')
  }
  li.addEventListener('pointerenter', side)
  li.addEventListener('pointerleave', side)
})

/* Cursor label and magnetic buttons */
if (mouse && !calm) {
  const ring = $('.cursor')
  const rx = gsap.quickTo(ring, 'x', { duration: .35, ease: 'power3' })
  const ry = gsap.quickTo(ring, 'y', { duration: .35, ease: 'power3' })
  let label = ''
  const show = next => {
    if (next === label) return
    label = next
    if (next) ring.textContent = next
    gsap.to(ring, { '--s': next ? 1 : 0, duration: .45, ease: next ? 'back.out(1.8)' : 'power3.out', overwrite: 'auto', onUpdate: () => { ring.style.scale = ring.style.getPropertyValue('--s') } })
  }
  addEventListener('pointermove', e => {
    rx(e.clientX)
    ry(e.clientY)
    show(e.target.closest?.('[data-cursor]')?.dataset.cursor ?? '')
  })
  root.addEventListener('pointerleave', () => show(''))

  $$('.button').forEach(el => {
    el.addEventListener('pointermove', e => {
      const b = el.getBoundingClientRect()
      gsap.to(el, { x: (e.clientX - b.left - b.width / 2) * .2, y: (e.clientY - b.top - b.height / 2) * .3, duration: .4, overwrite: 'auto' })
    })
    el.addEventListener('pointerleave', () => gsap.to(el, { x: 0, y: 0, duration: .9, ease: 'elastic.out(1, .4)', overwrite: 'auto' }))
  })
}

/* Clock: what time it is here in New Zealand, and how far that is from the visitor */
function tick() {
  const now = new Date()
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Pacific/Auckland', hour: '2-digit', minute: '2-digit' }).format(now)
  const nzParts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Pacific/Auckland', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(p => [p.type, Number(p.value)]))
  const nzUtc = Date.UTC(nzParts.year, nzParts.month - 1, nzParts.day, nzParts.hour, nzParts.minute)
  const localUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes())
  const gap = Math.round(((nzUtc - localUtc) / 36e5) * 2) / 2
  const hours = `${Math.abs(gap)} hour${Math.abs(gap) === 1 ? '' : 's'}`
  $('.clock').textContent = `It’s ${time} for me in Hamilton, New Zealand. ` + (gap ? `I’m ${hours} ${gap > 0 ? 'ahead of' : 'behind'} you.` : 'Same time as you.')
}
tick()
setInterval(tick, 15000)

/* Copy email (works for both the footer button and the popup button) */
$$('[data-copy]').forEach(btn => {
  const original = btn.textContent
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(btn.dataset.copy)
      btn.textContent = 'Copied!'
    } catch {
      btn.textContent = btn.dataset.copy
    }
    setTimeout(() => { btn.textContent = original }, 2200)
  })
})

/* Pop-up contact window */
const popup = $('#contact-popup')
const openBtns = $$('[data-open-popup]')
const closeBtns = $$('[data-close-popup]')
const briefForm = $('#brief-form')
const selectedServices = new Set(['Reels'])
let lastFocused = null

function openPopup() {
  if (!popup || !popup.hidden) return
  lastFocused = document.activeElement
  popup.hidden = false
  popup.classList.remove('closing')
  root.classList.add('popup-open')
  lenis?.stop()
  setTimeout(() => $('#brief-name')?.focus(), 80)
}

function closePopup() {
  if (!popup || popup.hidden || popup.classList.contains('closing')) return
  popup.classList.add('closing')
  setTimeout(() => {
    popup.hidden = true
    popup.classList.remove('closing')
    root.classList.remove('popup-open')
    lenis?.start()
    lastFocused?.focus?.()
  }, 220)
}

openBtns.forEach(btn => btn.addEventListener('click', openPopup))
closeBtns.forEach(btn => btn.addEventListener('click', closePopup))
popup?.addEventListener('click', e => { if (e.target === popup) closePopup() })
addEventListener('keydown', e => { if (e.key === 'Escape' && popup && !popup.hidden) closePopup() })

$$('.chip').forEach(chip => {
  chip.addEventListener('click', () => {
    const service = chip.dataset.service
    const next = chip.getAttribute('aria-pressed') !== 'true'
    chip.setAttribute('aria-pressed', String(next))
    if (next) selectedServices.add(service)
    else selectedServices.delete(service)
  })
})

briefForm?.addEventListener('submit', e => {
  e.preventDefault()
  const channel = e.submitter?.dataset.channel || 'whatsapp'
  const name = $('#brief-name').value.trim() || 'Someone'
  const message = $('#brief-msg').value.trim() || 'I have raw footage and would love to discuss editing options.'
  const services = selectedServices.size ? [...selectedServices].join(', ') : 'Video editing'
  const fullText = `Hey Yogaprabu!\n\nName/Brand: ${name}\nInterested in: ${services}\n\n${message}`

  if (channel === 'whatsapp') {
    window.open(`https://wa.me/64274495717?text=${encodeURIComponent(fullText)}`, '_blank', 'noopener,noreferrer')
  } else {
    const subject = encodeURIComponent(`Project enquiry from ${name} (${services})`)
    window.location.href = `mailto:yogaprabu.pro@gmail.com?subject=${subject}&body=${encodeURIComponent(fullText)}`
  }
  closePopup()
})
