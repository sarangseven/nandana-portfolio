import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { createScene } from './scene.js';
import { PALETTES } from './palettes.js';
import poster from './poster.webp';
import trackHero from './track_hero.json';
import trackEnd from './track_end.json';

gsap.registerPlugin(ScrollTrigger);
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
const small = matchMedia('(max-width:820px)').matches;
const scenes = [];

/* ---------- film: full size for sharp or large screens, a lighter one otherwise; opening index.html straight from a folder uses an inlined copy ---------- */
const big = !small && (window.devicePixelRatio || 1) > 1.25;
function makeVideo(name) {
  const v = document.createElement('video'); Object.assign(v, { muted: true, loop: true, playsInline: true, preload: 'auto' }); v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
  const use = (b) => { v.src = URL.createObjectURL(b); v.load(); };
  v.fetchFilm = () => {
    v.fetchFilm = () => {};
    if (location.protocol === 'file:') { const s = document.createElement('script'); s.src = `assets/${name}-inline.js`; s.onload = () => fetch(window.__media[name]).then((r) => r.blob()).then((b) => { delete window.__media[name]; use(b); }); document.head.append(s); return; }
    const u = `assets/${name}${big ? '' : '-sm'}.mp4?v=4`; fetch(u).then((r) => { if (!r.ok) throw r.status; return r.blob(); }).then((b) => use(new Blob([b], { type: 'video/mp4' }))).catch(() => { v.crossOrigin = 'anonymous'; v.src = u; v.load(); });
  };
  return v;
}

/* ---------- palettes ---------- */
let palette = root.dataset.palette;
$$('.palettes').forEach((box) => {
  Object.entries(PALETTES).forEach(([id, p]) => {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', p.label); b.title = p.label; b.dataset.id = id;
    b.innerHTML = `<i style="--s1:${p.swatch[0]};--s2:${p.swatch[1]}"></i>`; b.onclick = () => pick(id); box.append(b);
  });
  box.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const ids = Object.keys(PALETTES); pick(ids[(ids.indexOf(palette) + d + ids.length) % ids.length]); $(`[data-id=${palette}]`, box).focus(); });
});
function pick(id, first) {
  palette = id; root.dataset.palette = id; if (!first) try { localStorage.setItem('palette', id); } catch (e) {}
  $$('.palettes button').forEach((b) => { const on = b.dataset.id === id; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
  scenes.forEach((s) => s.setPalette(id, first || reduced ? 0 : 1.1)); $('meta[name=theme-color]').content = PALETTES[id].mid; drawDots();
}

/* ---------- title: both lines are set to exactly the same width ---------- */
const lines = $$('h1 .ln'); lines.forEach((l) => { l.innerHTML = [...l.textContent].map((c) => `<i>${c}</i>`).join(''); });
function fit() { const W = $('.name').clientWidth; lines.forEach((l) => { l.style.fontSize = '100px'; const w = l.scrollWidth; l.style.fontSize = (100 * W) / w + 'px'; }); }

/* ---------- smooth scroll ---------- */
let lenis = null;
if (!reduced) {
  lenis = new Lenis({ lerp: 0.105, wheelMultiplier: 1, anchors: false });
  lenis.on('scroll', ScrollTrigger.update); gsap.ticker.add((t) => lenis.raf(t * 1000)); lenis.stop(); gsap.ticker.lagSmoothing(400, 33);
}
$$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => { const t = $(a.getAttribute('href')); if (!t || !lenis) return; e.preventDefault(); lenis.scrollTo(t, { duration: 1.5, easing: (x) => 1 - Math.pow(1 - x, 4) }); try { history.replaceState(null, '', a.getAttribute('href')); } catch (err) {} t.setAttribute('tabindex', '-1'); t.focus({ preventScroll: true }); }));

/* ---------- scenes ---------- */
let S = null, E = null, heroFilm = null;
function boot() {
  try {
    S = createScene($('#scene'), { variant: 'hero', video: (heroFilm = makeVideo('nandana-hero')), frame: [496, 592], split: 0.585, ball: [0.498, 0.752, 0.474], head: trackHero, poster, reduced });
    scenes.push(S); S.layout();
  } catch (e) { console.warn('WebGL unavailable, showing the still version', e); root.classList.add('nogl'); }
}
function bootEnd() {
  var endFilm; if (E || root.classList.contains('nogl')) return;
  try { E = createScene($('#scene-end'), { variant: 'end', video: (endFilm = makeVideo('nandana-wave')), frame: [400, 544], split: 0.51, ball: [0.49, 0.78, 0.46], head: trackEnd, reduced }); scenes.push(E); E.setPalette(palette, 0); E.layout(); E.warm(); E.film(); $$('canvas[id]'); endFilm.fetchFilm(); } catch (e) { console.warn(e); }
}
addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; const x = (e.clientX / innerWidth) * 2 - 1, y = (e.clientY / innerHeight) * 2 - 1; scenes.forEach((s) => { s.st.tx = x; s.st.ty = y; }); }, { passive: true });
/* only the scene on screen runs, and nothing runs in a hidden tab */
const vis = new Map();
const io = new IntersectionObserver((es) => { es.forEach((e) => vis.set(e.target.id, e.isIntersecting)); sync(); });
function sync() { const run = (s, id) => s && (!document.hidden && vis.get(id) && (s === E || s.warmed) ? s.play() : s.pause()); run(S, 'scene'); run(E, 'scene-end'); }
document.addEventListener('visibilitychange', sync);
new IntersectionObserver((es, o) => { if (es.some((e) => e.isIntersecting)) { o.disconnect(); bootEnd(); sync(); } }, { rootMargin: '1500px' }).observe($('#scene-end'));
addEventListener('touchend', () => sync(), { passive: true, once: true });

/* ---------- intro: a satin ribbon winds itself into a ball, the ball settles and becomes her seat, the ribbon becomes the silk behind her ---------- */
async function intro() {
  const skip = !S || reduced || (location.hash && $(location.hash));
  const done = () => { clearTimeout(window.__failsafe); $('.loader').classList.remove('leaving'); if (S) { S.dropBall(); S.film(); } if (lenis) { lenis.start(); gsap.ticker.lagSmoothing(0); } ScrollTrigger.refresh(); };
  if (S) { if (location.protocol !== 'file:') heroFilm.fetchFilm(); await S.warm(); }
  if (skip) {
    if (S) { S.st.intro = 1; S.st.rise = 0; S.sky.material.uniforms.uWipe.value = 9; S.silk.material.uniforms.uGrow.value = S.tail.material.uniforms.uGrow.value = 1.2; S.girl.material.uniforms.uReveal.value = 2; S.petals.material.uniforms.uOn.value = 1; heroFilm.fetchFilm(); if (reduced) { S.render(0); setInterval(() => S.render(0), 1000); } }
    root.classList.remove('loading'); S && (S.warmed = true); sync(); done(); if (location.hash && $(location.hash)) $(location.hash).scrollIntoView(); return;
  }
  const chars = $$('h1 i'), note = $$('.note span'), d = S.ball.userData, count = $('#count'), m = S.sky.material.uniforms, g = S.girl.material.uniforms, silk = S.silk.material.uniforms, tail = S.tail.material.uniforms;
  const n = { v: 0 }; let shown = -1; S.warmed = true; sync(); root.classList.add('started');
  const tl = gsap.timeline({ defaults: { ease: 'none' }, onComplete: done });
  $('.loader').addEventListener('click', () => gsap.to(tl, { timeScale: 3, duration: 0.3 }), { once: true });
  tl.fromTo('.loader-count,.loader-name,.loader-skip', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5, ease: 'power2.out' }, 0)
    // wind
    .to(d, { wind: 1, duration: 2.5, ease: 'sine.inOut' }, 0)
    .to(n, { v: 100, duration: 2.5, ease: 'sine.inOut', onUpdate() { const x = Math.round(n.v); if (x !== shown) count.textContent = shown = x; } }, 0)
    .to(d, { pull: 1, duration: 0.75, ease: 'power2.in' }, 1.95)
    // travel: the ball drops into place while the studio light opens into sky
    .addLabel('go', 2.45)
    .add(() => { root.classList.remove('loading'); $('.loader').classList.add('leaving'); }, 'go')
    .to('.loader-count', { yPercent: 26, autoAlpha: 0, duration: 0.55, ease: 'power2.in' }, 'go-=0.1')
    .to('.loader-name,.loader-skip', { autoAlpha: 0, duration: 0.4 }, 'go-=0.1')
    .to(S.st, { squash: -0.05, duration: 0.35, ease: 'sine.inOut' }, 'go-=0.05')
    .to(S.st, { intro: 1, duration: 1.35, ease: 'power2.inOut' }, 'go')
    .to(S.st, { squash: 0.06, duration: 0.3, ease: 'sine.in' }, 'go+=0.95')
    .to(S.st, { squash: 0, duration: 0.9, ease: 'elastic.out(1,0.55)' }, 'go+=1.25')
    .to(m.uWipe, { value: 1, duration: 1.9, ease: 'sine.inOut' }, 'go+=0.1')
    .fromTo([silk.uGrow, tail.uGrow], { value: 0 }, { value: 1.2, duration: 2.0, ease: 'power2.inOut', stagger: 0.12 }, 'go+=0.35')
    // she appears from the seat upward, and the drawn yarn takes over from the satin ball
    .to(g.uReveal, { value: 1.5, duration: 1.45, ease: 'sine.inOut' }, 'go+=0.8')
    .to(S.st, { rise: 0, duration: 1.6, ease: 'power3.out' }, 'go+=0.85')
    .to(d.wu.uFade, { value: 0, duration: 0.7, ease: 'sine.inOut' }, 'go+=1.2')
    .to(S.petals.material.uniforms.uOn, { value: 1, duration: 1.4, ease: 'sine.out' }, 'go+=1.2')
    // words
    .fromTo(chars, { yPercent: 60, rotateX: -80, autoAlpha: 0 }, { yPercent: 0, rotateX: 0, autoAlpha: 1, duration: 1.25, ease: 'expo.out', stagger: 0.032 }, 'go+=1.5')
    .fromTo(note, { clipPath: 'inset(-20% 100% -30% 0)' }, { clipPath: 'inset(-20% -5% -30% 0)', duration: 0.8, ease: 'sine.inOut', stagger: 0.45 }, 'go+=1.85')
    .fromTo('.ring', { scale: 0 }, { scale: 1, duration: 0.8, ease: 'back.out(1.7)' }, 'go+=2.0')
    .fromTo('.meta,.foot,.solo', { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 'go+=1.75')
    .fromTo('.dock', { autoAlpha: 0, scale: 0.9 }, { autoAlpha: 1, scale: 1, duration: 0.9, ease: 'expo.out' }, 'go+=1.75')
    .add(() => lenis && lenis.start(), 'go+=2.2');
}

/* ---------- scroll motion ---------- */
function motion() {
  const wide = matchMedia('(min-width:821px)').matches;
  /* dock highlight */
  $$('.dock a').forEach((a) => { const t = $(a.getAttribute('href')); ScrollTrigger.create({ trigger: t, start: 'top 45%', end: 'bottom 45%', onToggle: (s) => (s.isActive ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')) }); });
  if (reduced) return;
  /* hero settles back into a card while the page slides over it */
  gsap.timeline({ scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom 30%', scrub: true, onUpdate: (s) => S && (S.st.scroll = s.progress) } })
    .to('.stage', { scale: 0.92, borderRadius: 44, ease: 'none', duration: 1 }, 0)
    .to(lines[0], { xPercent: -9, ease: 'none', duration: 1 }, 0).to(lines[1], { xPercent: 9, ease: 'none', duration: 1 }, 0)
    .to('.note', { yPercent: -70, opacity: 0, ease: 'none', duration: 0.5 }, 0);
  /* words fill in */
  const fill = $('.fill'); fill.setAttribute('aria-label', fill.textContent); fill.innerHTML = fill.textContent.split(' ').map((w) => `<span aria-hidden="true">${w}</span>`).join(' ');
  gsap.fromTo($$('span', fill), { opacity: 0.13 }, { opacity: 1, stagger: 0.5, duration: 1, ease: 'none', scrollTrigger: { trigger: fill, start: 'top 82%', end: 'top 34%', scrub: 0.4 } });
  gsap.from('.chips li', { y: 34, opacity: 0, stagger: 0.07, duration: 0.9, ease: 'expo.out', scrollTrigger: { trigger: '.chips', start: 'top 90%' } });
  /* headings tip up out of the page */
  $$('main>section>h2:not(.fill)').forEach((h) => gsap.from(h, { rotateX: -38, y: 60, opacity: 0, transformPerspective: 900, transformOrigin: '50% 100%', duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: h, start: 'top 88%' } }));
  /* stacked roles */
  gsap.to('.slab.a', { scale: 0.93, rotateX: 5, ease: 'none', scrollTrigger: { trigger: '.slab.b', start: 'top 85%', end: 'top 12%', scrub: true } });
  /* thread drawings */
  $$('.draw path').forEach((p) => gsap.fromTo(p, { strokeDashoffset: 1.1 }, { strokeDashoffset: 0, ease: 'none', scrollTrigger: { trigger: p.closest('.card'), start: 'top 85%', end: 'top 30%', scrub: 0.6 } }));
  ScrollTrigger.batch('.card,.work', { start: 'top 90%', onEnter: (b) => gsap.fromTo(b, { opacity: 0, y: 70, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 1.1, stagger: 0.1, ease: 'expo.out', clearProps: 'transform,opacity' }), once: true });
  gsap.set('.card,.work', { opacity: 0 });
  /* yarn rolls along the process */
  const bob = $('.bob'), track = $('.track'), live = $('.live');
  if (wide) {
    const len = live.getTotalLength(); let pts = []; const N = 160; const build = () => { const b = $('.thread').getBoundingClientRect(); pts = Array.from({ length: N + 1 }, (_, i) => { const p = live.getPointAtLength((len * i) / N); return [(p.x / 1200) * b.width, (p.y / 140) * b.height]; }); }; build(); addEventListener('resize', build);
    live.removeAttribute('vector-effect'); 
    const clip = document.createElementNS('http://www.w3.org/2000/svg', 'clipPath'); clip.id = 'reveal'; clip.innerHTML = '<rect x="-10" y="-40" width="0" height="220"/>'; $('.thread').prepend(clip); live.setAttribute('clip-path', 'url(#reveal)'); const rect = $('rect', clip);
    const put = (q) => { const f = q * N, i = Math.min(N - 1, f | 0), k = f - i, x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k; bob.style.transform = `translate3d(${x}px,${y}px,0) rotate(${x * 2.6}deg)`; rect.setAttribute('width', (x / pts[N][0]) * 1200 + 10); }; put(0);
    ScrollTrigger.create({ trigger: track, start: 'top 78%', end: 'top 18%', scrub: 0.5, animation: gsap.fromTo({ q: 0 }, { q: 0 }, { q: 1, ease: 'none', onUpdate() { put(this.targets()[0].q); } }) });
    gsap.from('.steps li', { opacity: 0.35, stagger: 0.5, ease: 'none', scrollTrigger: { trigger: track, start: 'top 85%', end: 'top 48%', scrub: 0.4 } });
  } else ScrollTrigger.create({ trigger: track, start: 'top 70%', end: 'bottom 60%', onUpdate: (s) => { track.style.setProperty('--p', s.progress); const y = s.progress * (track.clientHeight - 12); bob.style.transform = `translate3d(0,${y}px,0) rotate(${y * 2.6}deg)`; } });
  $$('.certs li').forEach((l) => gsap.from(l, { opacity: 0, y: 26, duration: 0.9, ease: 'expo.out', scrollTrigger: { trigger: l, start: 'top 94%' } }));
  $$('.places img').forEach((i) => gsap.fromTo(i, { yPercent: -14 }, { yPercent: 0, ease: 'none', scrollTrigger: { trigger: i.parentNode, start: 'top bottom', end: 'bottom top', scrub: true } }));
  gsap.from('.end-t>*', { y: 50, opacity: 0, duration: 1.1, stagger: 0.1, ease: 'expo.out', scrollTrigger: { trigger: '.end', start: 'top 45%' } });
  const bye = $('.bye'); bye.setAttribute('aria-label', bye.textContent); bye.innerHTML = bye.textContent.split(' ').map((w) => `<span aria-hidden="true" style="white-space:nowrap">${[...w].map((c) => `<i style="display:inline-block;font-style:normal">${c}</i>`).join('')}</span>`).join(' '); bye.setAttribute('role', 'text');
  gsap.from($$('i', bye), { yPercent: 60, rotateX: -90, opacity: 0, transformPerspective: 700, transformOrigin: '50% 100%', duration: 1.1, stagger: 0.03, ease: 'expo.out', scrollTrigger: { trigger: '.end', start: 'top 20%' } });
  /* cards lean toward the pointer */
  if (matchMedia('(hover:hover)').matches) $$('.tilt').forEach((c) => {
    c.addEventListener('pointermove', (e) => { const r = c.getBoundingClientRect(); c.style.setProperty('--ry', ((e.clientX - r.left) / r.width - 0.5) * 7 + 'deg'); c.style.setProperty('--rx', (0.5 - (e.clientY - r.top) / r.height) * 7 + 'deg'); });
    c.addEventListener('pointerleave', () => { c.style.setProperty('--ry', '0deg'); c.style.setProperty('--rx', '0deg'); });
  });
}

/* ---------- small dot field for the prediction project ---------- */
let dotC;
function drawDots(t = 0) {
  const host = $('.dots'); if (!host) return; if (!dotC) { dotC = document.createElement('canvas'); host.append(dotC); }
  const w = host.clientWidth, h = host.clientHeight, d = Math.min(devicePixelRatio || 1, 2); if (!w) return; if (dotC.width !== Math.round(w * d)) { dotC.width = Math.round(w * d); dotC.height = Math.round(h * d); }
  const x = dotC.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); const g = 19, P = PALETTES[palette], hs = [[0.28, 0.42, 0.2], [0.66, 0.6, 0.26], [0.84, 0.24, 0.13]];
  for (let j = 0; j * g < h + g; j++) for (let i = 0; i * g < w + g; i++) { const px = i * g + 8, py = j * g + 8; let s = 0; hs.forEach(([a, b, r], k) => { const e = Math.hypot(px / w - a, ((py / h - b) * h) / w) / r; s += Math.exp(-e * e * 2.2) * (0.78 + 0.22 * Math.sin(t * 1.3 + k * 2 - e * 3)); }); s = Math.min(1, s); x.globalAlpha = 0.22 + s * 0.78; x.fillStyle = s > 0.62 ? P.silkLight : s > 0.3 ? P.silk : '#fff'; x.beginPath(); x.arc(px, py, 1.6 + s * 6, 0, 7); x.fill(); }
}
if (!reduced) { let on = false, f = 0; new IntersectionObserver((e) => (on = e[0].isIntersecting)).observe($('.dots')); gsap.ticker.add((t) => { if (on && ++f % 2) drawDots(t); }); }

/* ---------- local time and weather ---------- */
(() => {
  const panels = $$('.places figure'), clock = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true });
  const tick = () => { panels.forEach((p) => ($('time', p).textContent = clock.format(new Date()) + ' IST')); setTimeout(tick, 60000 - (Date.now() % 60000)); };
  const weather = async (p) => { const o = $('.wx', p); try { const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.dataset.lat}&longitude=${p.dataset.lon}&current=temperature_2m&timezone=Asia%2FKolkata`); if (!r.ok) throw 0; const c = (await r.json()).current; if (typeof c.temperature_2m !== 'number') throw 0; o.textContent = `, ${Math.round(c.temperature_2m)}°C`; } catch (e) { o.textContent = ''; } };
  tick(); const all = () => panels.forEach(weather); all(); setInterval(all, 18e5);
})();

boot(); pick(palette, true);
const fonts = document.fonts ? Promise.race([document.fonts.load('100px Anton'), new Promise((r) => setTimeout(r, 2500))]) : Promise.resolve();
fonts.then(() => { fit(); motion(); addEventListener('resize', fit); $$('canvas[id]').forEach((c) => io.observe(c)); intro(); });
window.__scenes = scenes;
