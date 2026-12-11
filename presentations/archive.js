'use strict';
(() => {
const $ = s => document.querySelector(s);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const btn = (cls, text, onclick) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = onclick; return b; };
const {talks, selected, sections} = window.archive;
const lookup = Object.fromEntries(talks.map(t => [t.id, t]));
const pad = n => String(n).padStart(2, '0');
const slidePath = (id, n) => `slides/${id}-${pad(n)}.webp`;
const thumbPath = (id, n) => `thumbs/${id}-${pad(n)}.webp`;
const yearOf = t => t.date.slice(-4);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const dateAndEvent = t => [t.date, t.event].filter(Boolean).join(' · ');

// Superdeck: slides picked from across the archive, in one order, with its own cover and end card.
const HL = {key: 'superdeck', label: 'Superdeck', title: 'From first users to repeat users'};
const hlSections = [];
{ let at = 0; for (const [name, count] of sections) { hlSections.push({name, from: at, to: at + count - 1}); at += count; } }
const sectionAt = i => hlSections.find(s => i >= s.from && i <= s.to)?.name || '';
const hlSummary = `${Math.floor(selected.length / 10) * 10}+ slides from ${new Set(selected.map(s => s[0])).size} talks`;

// Folders: Superdeck first, then one per year in the manifest, newest first.
const years = [...new Set(talks.map(yearOf))].sort((a, b) => b - a);
const folders = [HL.key, ...years];
const folderLabel = k => k === HL.key ? HL.label : k;

const stack = $('#stack'), tabsEl = $('#tabs'), edges = $('#edges'), lid = $('#lid'), inside = $('#inside'), sheet = $('#sheet');
const viewer = $('.viewer');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

let key = '', view = '', seq = [], pos = 0, deckId = '', trigger = null, settleTimer = 0;

/* ---------- Light switch, same as the other standalone pages ---------- */
{
  const mode = $('.mode');
  const paintMode = () => mode.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(document.documentElement.dataset.theme === b.dataset.mode)));
  mode.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    document.documentElement.dataset.theme = b.dataset.mode;
    try { localStorage.setItem('theme', b.dataset.mode); } catch {}
    document.querySelector('meta[name="theme-color"]').content = b.dataset.mode === 'dark' ? '#171717' : '#ffffff';
    paintMode();
  }));
  paintMode();
}

/* ---------- Paper sound (interaction only) ---------- */
let muted = false, cx = null, clip = null, playing = null;
try { muted = localStorage.getItem('archive-muted') === '1'; } catch {}
const muteBtn = $('#mute');
// One sound switch for the page: the paper rustle and the light switch's click.
const paintMute = () => { muteBtn.setAttribute('aria-pressed', String(!muted)); muteBtn.title = muted ? 'Sound off' : 'Sound on'; document.querySelector('silver-toggle')?.toggleAttribute('muted', muted); };
paintMute();
const audioImg = new Image();
function getClip() {
  if (clip || !audioImg.naturalWidth) return clip;
  const c = document.createElement('canvas'); c.width = audioImg.naturalWidth; c.height = audioImg.naturalHeight;
  const g = c.getContext('2d'); g.drawImage(audioImg, 0, 0);
  const p = g.getImageData(0, 0, c.width, c.height).data;
  clip = cx.createBuffer(1, 17160, 22000);
  const b = clip.getChannelData(0);
  for (let i = 0; i < b.length; i++) { const v = p[(i / 3 | 0) * 4 + i % 3] / 127.5 - 1; b[i] = Math.sign(v) * Math.expm1(Math.abs(v) * Math.log(32)) / 31; }
  return clip;
}
async function rustle(soft = false) {
  if (muted) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    // The rustle is a short recording packed into a tiny PNG, fetched on the first click only.
    if (!audioImg.src) { audioImg.src = 'art/sound.png'; await audioImg.decode(); }
    cx ??= new AC(); await cx.resume();
    if (muted || !getClip()) return;
    try { playing?.stop(); } catch {}
    const src = cx.createBufferSource(), vol = cx.createGain();
    playing = src; src.buffer = clip; src.playbackRate.value = soft ? 1.2 : 1; vol.gain.value = soft ? .14 : .26;
    src.connect(vol); vol.connect(cx.destination);
    src.onended = () => { src.disconnect(); vol.disconnect(); if (playing === src) playing = null; };
    src.start();
  } catch {}
}
muteBtn.onclick = () => {
  muted = !muted; paintMute();
  try { localStorage.setItem('archive-muted', muted ? '1' : '0'); } catch {}
  if (muted) { try { playing?.stop(); } catch {} playing = null; } else rustle(true);
};

/* ---------- Tabs and the stack ---------- */
const tabs = folders.map(k => {
  // A tab opens its folder; the open folder's own tab closes it again.
  const b = btn('tab', null, () => (stack.dataset.open === 'true' && key === k ? closeFolder() : openFolder(k, b))); b.id = `tab-${k}`; b.dataset.folder = k;
  b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'inside');
  b.append(el('span', '', folderLabel(k)));
  for (const ev of ['pointerenter', 'pointerdown', 'focus']) b.addEventListener(ev, () => warm(k), {once: true, passive: true});
  tabsEl.append(b); return b;
});
edges.replaceChildren(...folders.slice(1).map(() => el('i')));
lid.onclick = () => openFolder(HL.key, lid);
lid.addEventListener('pointerdown', () => warm(HL.key), {once: true, passive: true});

// Start fetching a folder's first images as soon as a finger or cursor reaches its tab.
const warmed = new Set();
function warm(k) {
  if (warmed.has(k)) return; warmed.add(k);
  const srcs = k === HL.key ? [slidePath(...selected[0])] : talks.filter(t => yearOf(t) === k).slice(0, 6).map(t => thumbPath(t.id, t.pages[0]));
  for (const src of srcs) { const i = new Image(); i.src = src; }
}
// The Superdeck's first slide is small: fetch it once the page is idle.
addEventListener('load', () => (window.requestIdleCallback || setTimeout)(() => warm(HL.key), {timeout: 2000}), {once: true});

// Depth 0 is the folder in front. The open folder moves to the front; the rest keep their order behind it.
function restack(front) {
  const fi = folders.indexOf(front);
  tabs.forEach((t, i) => { const d = i === fi ? 0 : (i < fi ? i + 1 : i); t.style.setProperty('--d', d); t.dataset.d = d; });
  [...edges.children].forEach((e, i) => e.style.setProperty('--d', i + 1));
}
restack(HL.key);

function setHash(h) { const url = h ? `#${h}` : location.pathname + location.search; if (location.hash.slice(1) !== h) history.replaceState(null, '', url); }

// The line across the top of the sheet: where you are, and a way back up.
function crumb(parts) {
  $('#crumb').replaceChildren(...parts.flatMap((p, i) => {
    const node = typeof p === 'string' ? el('span', i ? 'muted' : 'here', p) : btn('up', `← ${p.label}`, p.go);
    return i ? [el('span', 'sep', ' · '), node] : [node];
  }));
}

/* ---------- Opening and closing ---------- */
function openFolder(k, from, {quiet = false, fromHash = false} = {}) {
  if (stack.dataset.open === 'true' && key === k && !fromHash && (k === HL.key ? view === 'deck' && pos === 0 : view === 'covers')) return;
  const wasOpen = stack.dataset.open === 'true';
  trigger = tabs[folders.indexOf(k)];
  key = k; restack(k);
  tabs.forEach(t => t.setAttribute('aria-expanded', String(t.dataset.folder === k)));
  inside.hidden = false; lid.inert = true;
  stack.dataset.open = 'true';
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => { stack.dataset.settled = 'true'; }, reduced.matches ? 0 : 800);
  if (wasOpen && !reduced.matches) { sheet.style.animation = 'none'; void sheet.offsetWidth; sheet.style.animation = ''; }
  if (k === HL.key) openDeck(HL.key); else showCovers(k);
  if (!fromHash) setHash(k);
  if (!quiet) rustle();
  if (from === lid) $('#close').focus({preventScroll: true});
}

function closeFolder() {
  if (stack.dataset.open !== 'true') return;
  clearTimeout(settleTimer);
  stack.dataset.settled = 'false';
  stack.dataset.open = 'false';
  lid.inert = false;
  tabs.forEach(t => t.setAttribute('aria-expanded', 'false'));
  restack(HL.key);
  settleTimer = setTimeout(() => { inside.hidden = true; }, reduced.matches ? 0 : 720);
  view = ''; key = ''; setHash('');
  (trigger || tabs[0]).focus({preventScroll: true});
  rustle(true);
}

/* ---------- Deck covers in a year ---------- */
function showCovers(year) {
  view = 'covers'; deckId = '';
  const list = talks.filter(t => yearOf(t) === year);
  crumb([year, `${plural(list.length, 'talk')}, ${list.reduce((x, t) => x + t.pages.length, 0)} slides`]);
  $('#covers').replaceChildren(...list.map((d, n) => {
    const li = el('li'), b = btn('deck', null, () => { openDeck(d.id); rustle(); $('#talk-title').focus({preventScroll: true}); });
    const im = el('img'); im.src = thumbPath(d.id, d.pages[0]); im.alt = ''; im.width = 480; im.height = 270; im.decoding = 'async';
    if (n >= 6) im.loading = 'lazy';
    b.append(im, el('b', '', d.title), el('small', '', [dateAndEvent(d), d.video && 'Video'].filter(Boolean).join(' · ')));
    li.append(b); return li;
  }));
  $('#listing').hidden = false; $('#reading').hidden = true;
}

/* ---------- Superdeck cover and end card ---------- */
function coverCard() {
  const c = el('div', 'tc');
  c.append(el('p', 'tc-kicker', 'Superdeck'), el('p', 'tc-title', HL.title));
  const ol = el('ol', 'tc-contents');
  for (const s of hlSections) {
    const b = btn('', null, () => turn(s.from + 1));
    b.append(el('span', 'tc-name', s.name), el('span', 'tc-pages', `${s.from + 1}–${s.to + 1}`));
    const li = el('li'); li.append(b); ol.append(li);
  }
  c.append(ol, btn('tc-link', 'Start →', () => turn(1)));
  return c;
}
function endCard() {
  const c = el('div', 'tc');
  c.append(el('p', 'tc-kicker', 'End of the superdeck'), el('p', 'tc-title', 'Explore every talk'));
  const row = el('p', 'tc-row');
  for (const y of years) row.append(btn('tc-link', `${y} →`, () => openFolder(y)));
  c.append(row); return c;
}

/* ---------- Slide reader ---------- */
const slideNo = i => deckId === HL.key ? i : i + 1;
const slideTotal = () => deckId === HL.key ? selected.length : seq.length;
const countLabel = (s, i) => s.kind === 'cover' ? 'Cover' : s.kind === 'end' ? 'End' : `${slideNo(i)} / ${slideTotal()}`;

function openDeck(id, start = 0) {
  view = 'deck'; deckId = id;
  const isHL = id === HL.key;
  seq = isHL
    ? [{kind: 'cover'}, ...selected.map(([d, n], i) => ({kind: 'slide', id: d, n, section: sectionAt(i)})), {kind: 'end'}]
    : lookup[id].pages.map(n => ({kind: 'slide', id, n}));
  pos = Math.max(0, Math.min(seq.length - 1, start));
  if (isHL) crumb([HL.label, hlSummary]);
  else crumb([{label: yearOf(lookup[id]), go: backToCovers}]);
  $('#talk-title').textContent = isHL ? HL.title : lookup[id].title;
  $('#src-chapter-row').hidden = !isHL;
  $('#number').replaceChildren(...seq.map((s, i) => new Option(countLabel(s, i), i)));
  setIndex(false);
  $('#listing').hidden = true; $('#reading').hidden = false;
  paint(false);
}

function backToCovers() { showCovers(key); setHash(key); rustle(); $('#covers button')?.focus({preventScroll: true}); }

function paint(animate) {
  const s = seq[pos], im = $('#slide'), card = $('#card'), isCard = s.kind !== 'slide';
  im.hidden = isCard; card.hidden = !isCard;
  $('.reader').classList.toggle('carded', isCard);
  if (isCard) delete viewer.dataset.side;
  if (isCard) card.replaceChildren(s.kind === 'cover' ? coverCard() : endCard());
  else {
    const d = lookup[s.id];
    im.src = slidePath(s.id, s.n);
    im.alt = `${d.title}, ${dateAndEvent(d)}, original slide ${s.n}`;
    $('#src-date').textContent = d.date;
    $('#src-event').textContent = d.event;
    $('#src-event').parentElement.hidden = !d.event;
    $('#src-slide').textContent = deckId === HL.key ? `${s.n}, ${d.title}` : String(s.n);
    if (deckId === HL.key) $('#src-chapter').textContent = s.section;
    $('#watch').hidden = !d.video;
    if (d.video) $('#watch').href = d.video;
  }
  $('#count').textContent = countLabel(s, pos);
  $('#number').value = pos;
  $('#prev').disabled = pos === 0;
  $('#next').disabled = pos === seq.length - 1;
  const face = isCard ? card : im;
  if (animate && !reduced.matches) { face.classList.remove('turning'); void face.offsetWidth; face.classList.add('turning'); }
  for (const [i, b] of [...$('#index').querySelectorAll('button')].entries()) b.setAttribute('aria-current', String(i === pos));
  for (const k of [pos + 1, pos + 2, pos - 1]) if (seq[k]?.kind === 'slide') { const pre = new Image(); pre.src = slidePath(seq[k].id, seq[k].n); }
  setHash(pos ? `${deckId}/${pos + (deckId === HL.key ? 0 : 1)}` : deckId);
}

function turn(i) { if (i === pos || i < 0 || i >= seq.length) return; viewer.style.setProperty('--dir', i > pos ? 1 : -1); pos = i; paint(true); rustle(true); }

function setIndex(on) {
  const box = $('#index'), b = $('#all');
  box.hidden = !on; b.setAttribute('aria-expanded', String(on)); b.textContent = on ? 'Hide slides' : 'All slides';
  if (!on) { box.replaceChildren(); return; }
  box.replaceChildren(...seq.map((s, i) => {
    const li = el('li'), t = btn('', null, () => { turn(i); $('.viewer').scrollIntoView({block: 'nearest', behavior: reduced.matches ? 'auto' : 'smooth'}); });
    const name = s.kind === 'slide' ? pad(slideNo(i)) : countLabel(s, i);
    t.setAttribute('aria-label', s.kind === 'slide' ? `Slide ${slideNo(i)}` : name);
    t.setAttribute('aria-current', String(i === pos));
    if (s.kind === 'slide') { const im = el('img'); im.src = thumbPath(s.id, s.n); im.alt = ''; im.width = 480; im.height = 270; im.loading = 'lazy'; im.decoding = 'async'; t.append(im); }
    else t.append(el('i', 'mini', s.kind === 'cover' ? HL.title : 'End'));
    t.append(el('span', '', name));
    li.append(t); return li;
  }));
}

/* ---------- Controls ---------- */
$('#close').onclick = closeFolder;
$('#prev').onclick = () => turn(pos - 1);
$('#next').onclick = () => turn(pos + 1);
$('#number').onchange = e => turn(+e.target.value);
$('#all').onclick = () => { setIndex($('#index').hidden); rustle(true); };

document.addEventListener('keydown', e => {
  if (stack.dataset.open !== 'true' || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Escape') { closeFolder(); return; }
  if (view !== 'deck' || /^(SELECT|INPUT|TEXTAREA)$/.test(e.target.tagName || '')) return;
  const onControl = /^(BUTTON|A)$/.test(e.target.tagName || '');
  const step = {ArrowLeft: -1, ArrowRight: 1, PageUp: -1, PageDown: 1}[e.key] ?? (e.key === ' ' && !onControl ? (e.shiftKey ? -1 : 1) : 0);
  if (step) { e.preventDefault(); turn(pos + step); }
  else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); turn(e.key === 'Home' ? 0 : seq.length - 1); }
});

// Click the left third of a slide to go back, anywhere else to go forward.
const slideImg = $('#slide');
const sideAt = e => e.offsetX < slideImg.clientWidth / 3 ? 'prev' : 'next';
const markSide = e => { const s = e && sideAt(e); if (s && (s === 'prev' ? pos > 0 : pos < seq.length - 1)) viewer.dataset.side = s; else delete viewer.dataset.side; };
slideImg.addEventListener('click', e => { turn(pos + (sideAt(e) === 'prev' ? -1 : 1)); markSide(seq[pos].kind === 'slide' && e); });
slideImg.addEventListener('mousemove', markSide);
slideImg.addEventListener('mouseleave', () => markSide());

// Swipe to turn: finger on touch screens, two-finger swipe on a trackpad.
let touchX = null, touchY = 0;
viewer.addEventListener('touchstart', e => { touchX = e.touches[0].clientX; touchY = e.touches[0].clientY; }, {passive: true});
viewer.addEventListener('touchend', e => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX, dy = e.changedTouches[0].clientY - touchY; touchX = null;
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(pos + (dx < 0 ? 1 : -1));
});
let wheelSum = 0, wheelDone = false, wheelQuiet = 0;
viewer.addEventListener('wheel', e => {
  if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
  e.preventDefault();
  // One turn per gesture: wait for the trackpad's momentum to stop before the next.
  clearTimeout(wheelQuiet); wheelQuiet = setTimeout(() => { wheelSum = 0; wheelDone = false; }, 180);
  if (wheelDone) return;
  wheelSum += e.deltaX;
  if (Math.abs(wheelSum) > 60) { turn(pos + (wheelSum > 0 ? 1 : -1)); wheelDone = true; }
}, {passive: false});

/* ---------- Deep links: #superdeck, #superdeck/5, #2025, #ETHF, #ETHF/12 (#highlights and #start still work) ---------- */
function route() {
  let [target, n] = decodeURIComponent(location.hash.slice(1)).split('/');
  if (target === 'start' || target === 'highlights') target = HL.key;
  if (!target) { if (stack.dataset.open === 'true') closeFolder(); return; }
  if (folders.includes(target)) {
    openFolder(target, null, {quiet: true, fromHash: true});
    if (target === HL.key && n) openDeck(HL.key, +n);
  } else if (lookup[target]) {
    openFolder(yearOf(lookup[target]), null, {quiet: true, fromHash: true});
    openDeck(target, n ? +n - 1 : 0);
  }
}
addEventListener('hashchange', route);
route();
})();
