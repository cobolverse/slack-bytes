// The page: input, sound, the panels, and the stage that runs the COBOL that draws.

import { createStage } from '../vendor/cobgl/stage.js';
import { compile } from '../vendor/cobgl/cobgl.js';
import { createEngine, DEPTH } from './engine.js';
import { LEVELS } from './pieces.js';
import { plan, step, shouldPad } from './bot.js';
import { sound, wake, toggleMute, isMuted } from './audio.js';

const $ = id => document.getElementById(id);
const LETTERS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
const SHAPE = 1.32;
const params = new URLSearchParams(location.search);
const hex2 = b => b.toString(16).toUpperCase().padStart(2, '0');
const text = async f => { const r = await fetch(f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.text(); };

const [BOARD, SPARKS, SPARK_DOT, RULES, ...BOOKS] = await Promise.all([
  'cobol/BOARD.cob', 'cobol/SPARKS.cob', 'cobol/SPARK-DOT.cob', 'cobol/RULES.cob', ...LEVELS.map(l => `copybooks/${l.file}`),
].map(text));
const levels = LEVELS.map((l, i) => ({ ...l, text: BOOKS[i] }));

/* ---- the rules, compiled from COBOL to JavaScript; one copy for each game */
const rulesCode = compile(RULES, { target: 'js', file: 'RULES.cob' }).code;
const newRules = () => new Function(rulesCode)();
const seedOf = () => Number(params.get('seed')) || (Date.now() & 0x7fffffff);

/* ---- the stage */
const canvas = $('board');
let stage, broken = null;
try {
  stage = createStage(canvas, { pixelRatio: Math.min(devicePixelRatio || 1, 2) });
  const r = stage.edit([
    { name: 'BOARD', pixel: BOARD, file: 'BOARD.cob' },
    { name: 'SPARKS', vertex: SPARKS, vertexFile: 'SPARKS.cob', pixel: SPARK_DOT, file: 'SPARK-DOT.cob', mode: 'points', count: 512, blend: 'add' },
  ]);
  if (!r.ok) throw new Error(`${r.error.file}:${r.error.line}: ${r.error.message}`);
} catch (e) { broken = e; }
if (broken) {
  $('title').querySelector('.card').innerHTML = `<h2 class="big">NO GPU</h2><p>${broken.message}</p><p class="small">Slack Bytes is drawn by COBOL that cobgl compiles for WebGL 2.</p>`;
  throw broken;
}

/* ---- games: one the robot plays behind the title, one for you */
let demo = createEngine({ levels, rules: newRules(), seed: 7 });
demo.start(1);
let game = null;
let engine = demo;

/* ---- sparks */
const MAX_SPARKS = 512;
const sparks = [];
const sparkData = new Float32Array(MAX_SPARKS * 4);
function spark(x, y, vx, vy, kind, life = 1, decay = 1.2, grav = -9) {
  if (sparks.length >= MAX_SPARKS) sparks.shift();
  sparks.push({ x, y, vx, vy, kind, life, decay, grav });
}
function burstRow(row, bytes, cls, power = 1) {
  bytes.forEach((b, c) => {
    const k = cls[c] ?? 6;
    spark(c + 0.5, row + 0.5, (Math.random() - 0.5) * 6 * power, (3 + Math.random() * 7) * power, k * 1000 + b, 1, 0.75 + Math.random() * 0.4, -7);
    for (let i = 0; i < 2; i++) spark(c + Math.random(), row + Math.random(), (Math.random() - 0.5) * 9, (Math.random() * 6) * power, k, 1, 1.6 + Math.random(), -5);
  });
}

/* ---- feel: shake, flashes, toasts */
let shake = 0, shakeX = 0, shakeY = 0;
const kick = n => { shake = Math.min(1, shake + n); };
let toastTimer = 0;
function toast(msg, ms = 1800) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); toastTimer = ms; }
let bannerTimer = 0;
function banner(html, good = false, ms = 1400) { const b = $('banner'); b.innerHTML = html; b.className = 'banner' + (good ? ' good' : ''); void b.offsetWidth; bannerTimer = ms; }
const logLines = [];
function log(line, cls = 'info') {
  const t = new Date(), ts = [t.getHours(), t.getMinutes(), t.getSeconds()].map(n => String(n).padStart(2, '0')).join('.');
  logLines.push(`<span class="${cls}">${ts} ${line}</span>`);
  while (logLines.length > 9) logLines.shift();
  $('log').innerHTML = logLines.join('\n');
}

/** Where things are on screen, in CSS pixels: the same sums as MEASURE in BOARD.cob. */
function geometry(lrecl) {
  const W = canvas.clientWidth, H = canvas.clientHeight;
  const bw = Math.min(W / (lrecl + 3.6), H / ((DEPTH + 1.9) * SHAPE)), bh = bw * SHAPE;
  const left = (W - (lrecl + 3.6) * bw) / 2 + 0.6 * bw, bottom = (H - (DEPTH + 1.9) * bh) / 2 + 0.3 * bh;
  return { bw, bh, x: c => left + c * bw, y: r => H - (bottom + r * bh) };
}
function points(n, label, row, col) {
  const s = engine.state, g = geometry(s.lrecl);
  const el = document.createElement('div');
  el.className = 'points';
  el.innerHTML = `+${n.toLocaleString('en-US')}<small>${label}</small>`;
  el.style.left = `${g.x(col)}px`; el.style.top = `${g.y(row + 1.4)}px`;
  $('well').append(el);
  setTimeout(() => el.remove(), 1200);
}

/* ---- what the game says happened */
const listening = () => engine === game;
function handle(ev) {
  const s = engine.state, loud = listening();
  switch (ev.type) {
    case 'move': if (loud) sound.move(); break;
    case 'wall': if (loud) sound.wall(); break;
    case 'soft': if (loud) sound.soft(); break;
    case 'usage':
      if (loud) { sound.usage(ev.width); toast(`USAGE ${ev.usage}: ${ev.width} byte${ev.width === 1 ? '' : 's'}`, 900); }
      break;
    case 'refuse': if (loud) { sound.refuse(); toast(ev.why, 2200); } break;
    case 'slam': {
      if (loud) sound.slam(ev.fell);
      kick(Math.min(0.55, 0.12 + ev.fell * 0.03));
      for (let c = ev.col; c < ev.col + ev.width; c++) for (let i = 0; i < 2; i++) spark(c + Math.random(), ev.row + 1 + Math.random() * Math.min(ev.fell, 6), 0, -2 - Math.random() * 3, 6, 0.8, 2.6, 0);
      break;
    }
    case 'land': case 'overlay': {
      const cls = ev.parts[0].cls === 'text' ? 1 : ev.parts[0].cls === 'zoned' ? 2 : ev.parts[0].cls === 'packed' ? 3 : 4;
      for (let c = ev.col; c < ev.col + ev.width; c++) { spark(c + 0.5, ev.row, -1.5 - Math.random() * 3, 1 + Math.random() * 2, cls, 0.9, 2.2, -6); spark(c + 0.5, ev.row, 1.5 + Math.random() * 3, 1 + Math.random() * 2, cls, 0.9, 2.2, -6); }
      if (ev.type === 'land') { if (loud) sound.land(ev.width); }
      else {
        if (loud) sound.overlay();
        if (loud) toast(ev.bad ? `${ev.piece.name} put bad data in a number. This record will ABEND when it is written.` : `${ev.piece.name} REDEFINES ${ev.piece.redefines}: it shares the storage under it.`, ev.bad ? 2600 : 1700);
      }
      break;
    }
    case 'write': {
      if (loud) sound.write(ev.streak);
      const cls = s.cells[ev.row].map(c => c.cls || 6);
      burstRow(ev.row, ev.bytes, cls, 1);
      kick(0.25);
      if (loud) {
        points(ev.points, ev.slack ? `${ev.slack} SLACK` : ev.streak > 1 ? `BLOCKED ×${Math.min(ev.streak, 8)}` : 'WRITE', ev.row, s.lrecl / 2);
        log(`WRITE ${s.book.dataset} REC ${String(s.totalWritten).padStart(4, '0')} ${ev.slack ? `PADDED ${ev.slack}` : `FULL`} RC=00`, 'ok');
      }
      dump(s.lastWrite);
      break;
    }
    case 'pad': if (loud) { sound.land(4); log(`PAD ${ev.slack} BYTE${ev.slack === 1 ? '' : 'S'} OF SLACK WITH SPACES`, 'info'); } break;
    case 'abend': {
      if (loud) sound.abend();
      kick(1);
      const cls = s.cells[ev.row].map(() => 5);
      burstRow(ev.row, ev.bytes, cls, 1.4);
      const f = ev.field;
      const shown = ev.bytes.slice(f.start, f.start + f.length).map(hex2).join(' ');
      if (loud) {
        banner(`<strong>S0C7</strong>CEE3207S The system detected a data exception (System Completion Code=0C7).<br><code>${f.name}</code> ${f.pic} at +${f.start} holds <code>${shown}</code>`);
        log(`IEA995I SYMPTOM DUMP OUTPUT  ABEND CODE SYSTEM=0C7`, 'err');
        log(`${f.name} AT +${f.start}: ${shown} IS NOT ${f.cls === 'packed' ? 'PACKED DECIMAL' : 'ZONED DECIMAL'}`, 'err');
      }
      dump(s.lastWrite);
      break;
    }
    case 'streak-lost': break;
    case 'level':
      showBook();
      if (loud) { if (ev.level > 1) sound.level(); log(`OPEN OUTPUT ${ev.dataset}  LRECL=${s.lrecl}  RECFM=FB`, 'info'); }
      break;
    case 'close':
      if (loud) { sound.level(); banner(`<strong>CLOSED</strong>${ev.dataset}: ${s.written} records. Next dataset coming up.`, true, 1500); log(`CLOSE ${ev.dataset}  ${s.written} RECORDS  RC=00`, 'ok'); }
      break;
    case 'over':
      if (loud) {
        sound.over();
        log(`IEF450I SLACK STEP1 - ABEND=${ev.code === 'SB37' ? 'SB37' : 'S0C7'} U0000`, 'err');
        setTimeout(() => showOver(), 900);
      }
      break;
  }
}

/* ---- the panels */
function showBook() {
  const s = engine.state, book = s.book;
  $('book-name').textContent = book.file.replace('.cpy', '');
  $('book-from').textContent = `from cobolverse/${book.from}`;
  const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  $('book').innerHTML = book.text.replace(/\s+$/, '').split('\n').map(line => {
    const code = line.slice(7);
    if (line[6] === '*') return `<span class="line com">${esc(line.slice(6))}</span>`;
    const m = code.match(/^(\s*)(\d+)(\s+)([A-Z0-9-]+)(.*)$/);
    if (!m) return `<span class="line">${esc(code)}</span>`;
    const rest = esc(m[5]).replace(/\b(PIC|REDEFINES|OCCURS|VALUE|COMP-3|COMP-5|COMP-4|COMP|BINARY|PACKED-DECIMAL|TIMES|INDEXED|BY)\b/g, '<span class="kw">$1</span>');
    return `<span class="line" data-name="${m[4]}">${m[1]}<span class="lvl">${m[2]}</span>${m[3]}<span class="name">${m[4]}</span>${rest}</span>`;
  }).join('');
  $('dataset').textContent = book.dataset;
  $('lrecl').textContent = s.lrecl;
}
let hotName = null;
function markLine(name) {
  if (name === hotName) return;
  hotName = name;
  for (const el of $('book').querySelectorAll('.line.hot')) el.classList.remove('hot');
  const el = $('book').querySelector(`[data-name="${name}"]`);
  if (el) { el.classList.add('hot'); el.scrollIntoView?.({ block: 'nearest' }); }
}
function cellsHtml(piece, wide) {
  const out = [];
  for (const part of piece.parts) part.bytes.forEach(b => {
    const c = part.cls === 'text' ? 1 : part.cls === 'zoned' ? 2 : part.cls === 'packed' ? 3 : 4;
    const ch = b > 32 && b < 127 ? String.fromCharCode(b) : b === 32 ? '·' : hex2(b);
    out.push(`<i class="c${c}${piece.redefines ? ' redef' : ''}" title="${hex2(b)}">${ch.length > 1 ? '' : ch.replace('<', '&lt;')}</i>`);
  });
  return `<div class="bar${wide ? ' wide' : ''}">${out.join('')}</div>`;
}
function pieceCard(p) {
  const wide = p.width > 18;
  return `<div class="piece-card"><div class="src"><b>${p.name}</b>${p.line.slice(p.name.length)}</div>${cellsHtml(p, wide)}<div class="meta"><span>${p.width} byte${p.width === 1 ? '' : 's'}</span><span>${p.redefines ? 'REDEFINES' : p.parts[0].usage}</span></div></div>`;
}
const shown = {};
function setText(id, v) { if (shown[id] !== v) { shown[id] = v; $(id).innerHTML = v; } }
function hud() {
  const s = engine.state;
  if (!s) return;
  setText('score', s.score.toLocaleString('en-US'));
  setText('records', `${s.written}/${s.target}`);
  $('records-bar').style.width = `${Math.min(100, s.written / s.target * 100)}%`;
  setText('block', s.streak > 1 ? `×${Math.min(s.streak, 8)}` : '-');
  $('block').classList.toggle('hot', s.streak > 1);
  [...$('abends').children].forEach((el, i) => el.classList.toggle('on', i < s.abends));
  setText('next', s.next.map(p => `<li>${pieceCard(p)}</li>`).join(''));
  const p = s.piece;
  if (p) {
    setText('now', pieceCard(p) + `<div class="usages">${p.usages.filter(Boolean).map((u, i) => `<span class="${i === p.usage ? 'on' : ''}">${u}</span>`).join('')}</div>`);
    markLine(p.name);
  }
}
function dump(w) {
  if (!w) return;
  const rows = [];
  const cls = new Array(w.bytes.length).fill(0);
  for (const f of w.fields) for (let i = 0; i < f.length; i++) cls[f.start + i] = f.cls === 'text' ? 1 : f.cls === 'zoned' ? 2 : f.cls === 'packed' ? 3 : 4;
  const bad = new Set();
  if (!w.ok) for (let i = 0; i < w.bad.length; i++) bad.add(w.bad.start + i);
  const head = w.ok
    ? `WRITE ${w.dataset} REC ${String(w.number).padStart(4, '0')}  <span class="rc0">RC=00</span>  +${w.points.toLocaleString('en-US')}${w.slack ? `  ${w.slack} SLACK` : ''}`
    : `WRITE ${w.dataset}  <span class="rcx">ABEND S0C7</span>  ${w.bad.name} AT +${w.bad.start}`;
  rows.push(head);
  for (let at = 0; at < w.bytes.length; at += 16) {
    let h = '', c = '';
    for (let i = at; i < Math.min(at + 16, w.bytes.length); i++) {
      const b = w.bytes[i], k = bad.has(i) ? 'bad' : `h${cls[i]}`;
      if (i > at && (i - at) % 4 === 0) h += ' ';
      h += `<span class="${k}">${hex2(b)}</span>`;
      const ch = b >= 32 && b < 127 ? String.fromCharCode(b) : '.';
      c += `<span class="${k}">${ch === '<' ? '&lt;' : ch === '&' ? '&amp;' : ch}</span>`;
    }
    rows.push(`<span class="off">${at.toString(16).toUpperCase().padStart(4, '0')}</span>  ${h}${' '.repeat(Math.max(0, 35 - Math.min(16, w.bytes.length - at) * 2 - Math.floor((Math.min(16, w.bytes.length - at) - 1) / 4)))}  <span class="chr">*</span>${c}<span class="chr">*</span>`);
  }
  rows.push(w.fields.filter(f => !f.redefines || true).map(f => f.name).join(' '));
  $('dump').innerHTML = rows.join('\n');
}

/* ---- the pictures the COBOL reads */
const dataset = new Float32Array(24 * 32 * 4), pieceData = new Float32Array(32 * 4), recordData = new Float32Array(24 * 4);
function tables() {
  const s = engine.state;
  dataset.fill(0);
  for (let r = 0; r < 24; r++) for (let c = 0; c < 32; c++) {
    const i = (r * 32 + c) * 4, cell = r < DEPTH && c < s.lrecl ? s.cells[r][c] : null;
    if (!cell) { dataset[i] = -1; continue; }
    dataset[i] = cell.byte; dataset[i + 1] = cell.cls;
    dataset[i + 2] = (cell.first ? 1 : 0) + (cell.last ? 2 : 0) + (cell.shared ? 4 : 0) + (cell.bad ? 8 : 0);
    dataset[i + 3] = cell.slack ? 0 : cell.seed;
  }
  pieceData.fill(0);
  const p = s.piece;
  if (p) {
    const spoil = new Set(engine.preview());
    for (const part of p.parts) part.bytes.forEach((b, i) => {
      const at = part.at + i, j = at * 4;
      pieceData[j] = b; pieceData[j + 1] = part.cls === 'text' ? 1 : part.cls === 'zoned' ? 2 : part.cls === 'packed' ? 3 : 4;
      pieceData[j + 2] = (i === 0 ? 1 : 0) + (i === part.bytes.length - 1 ? 2 : 0) + (p.redefines ? 4 : 0) + (spoil.has(at) && Math.sin(performance.now() / 70) > 0 ? 8 : 0);
      pieceData[j + 3] = p.seed;
    });
  }
  for (let r = 0; r < 24; r++) {
    const row = r < DEPTH ? s.cells[r] : null, used = row ? row.filter(Boolean).length : 0;
    recordData[r * 4] = r < DEPTH ? s.flash[r] : 0;
    recordData[r * 4 + 1] = r < DEPTH ? s.bad[r] : 0;
    recordData[r * 4 + 2] = row ? s.lrecl - used : 0;
    recordData[r * 4 + 3] = used;
  }
  sparkData.fill(0);
  sparks.forEach((k, i) => { sparkData[i * 4] = k.x; sparkData[i * 4 + 1] = k.y; sparkData[i * 4 + 2] = Math.max(0, k.life); sparkData[i * 4 + 3] = k.kind; });
}

/* ---- input */
const DAS = 150, ARR = 40;
const held = new Map();
let lastDir = null, dirTimer = 0, soft = false;
const actions = {
  left: () => { engine.move(-1); }, right: () => { engine.move(1); },
  usage: () => engine.turn(), drop: () => engine.hardDrop(), pad: () => engine.pad(),
};
function press(key) {
  wake();
  if (engine !== game || !game || game.state.mode === 'over') { if (key === 'start' || key === 'drop' || key === 'usage') begin(); return; }
  if (key === 'pause') return togglePause();
  if (game.state.mode === 'paused') return;
  if (key === 'left' || key === 'right') { actions[key](); lastDir = key; dirTimer = -DAS; held.set(key, true); return; }
  if (key === 'soft') { soft = true; held.set('soft', true); return; }
  actions[key]?.();
}
function release(key) {
  held.delete(key);
  if (key === 'soft') soft = false;
  if (key === lastDir) lastDir = held.has('left') ? 'left' : held.has('right') ? 'right' : null;
}
const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'usage', KeyW: 'usage', KeyX: 'usage', KeyZ: 'usage',
  ArrowDown: 'soft', KeyS: 'soft', Space: 'drop', KeyF: 'pad', KeyP: 'pause', Escape: 'pause', Enter: 'start' };
addEventListener('keydown', e => {
  if (e.target.closest?.('input')) return;
  if (e.code === 'KeyM') { const m = toggleMute(); $('sound-state').textContent = m ? 'off' : 'on'; toast(m ? 'Sound off' : 'Sound on', 800); return; }
  const k = KEYS[e.code];
  if (!k) return;
  e.preventDefault();
  if (e.repeat) return;
  press(k);
});
addEventListener('keyup', e => { const k = KEYS[e.code]; if (k) release(k); });
addEventListener('blur', () => { held.clear(); soft = false; lastDir = null; if (game?.state.mode === 'playing' && engine === game) togglePause(); });
for (const b of $('touch').querySelectorAll('button')) {
  const key = b.dataset.key;
  b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('down'); b.setPointerCapture(e.pointerId); press(key); });
  const up = () => { b.classList.remove('down'); release(key); };
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
}
$('go').addEventListener('click', () => { wake(); begin(); });
$('again').addEventListener('click', () => { wake(); begin(); });
$('resume').addEventListener('click', () => togglePause());

function begin() {
  game = createEngine({ levels, rules: newRules(), seed: seedOf() });
  game.state; // none yet
  engine = game;
  sparks.length = 0;
  game.start(1);
  for (const ev of game.events.splice(0)) handle(ev);
  $('title').classList.add('hidden'); $('over').classList.add('hidden'); $('paused').classList.add('hidden');
  toastTimer = 0; $('toast').classList.remove('on'); bannerTimer = 0; $('banner').classList.add('hidden');
  if (matchMedia('(max-width: 720px), (pointer: coarse) and (max-width: 900px)').matches) { scrollTo(0, 0); requestAnimationFrame(() => scrollTo(0, 0)); }
  sound.start();
  log('IEF403I SLACK - STARTED', 'ok');
  canvas.focus?.();
}
function togglePause() {
  if (!game || engine !== game) return;
  game.pause();
  const paused = game.state.mode === 'paused';
  $('paused').classList.toggle('hidden', !paused);
  if (paused) dials();
}
function showOver() {
  const s = game.state;
  const best = Math.max(Number(localStorage.getItem('slack-bytes-best') || 0), s.score);
  try { localStorage.setItem('slack-bytes-best', String(best)); } catch { /* private mode */ }
  $('over-code').textContent = s.code === 'SB37' ? 'SB37' : 'S0C7';
  $('over-why').textContent = s.code === 'SB37' ? 'The dataset is out of space: the next field has nowhere to go.' : 'Three data exceptions, and the operator cancelled the job.';
  $('over-score').textContent = s.score.toLocaleString('en-US');
  $('over-records').textContent = s.totalWritten;
  $('over-best').textContent = best.toLocaleString('en-US');
  $('over').classList.remove('hidden');
}
function dials() {
  const box = $('dials');
  box.innerHTML = '';
  for (const d of stage.dials) {
    const label = document.createElement('label');
    const v = turned.get(d.name) ?? d.value;
    label.innerHTML = `<code>01 ${d.name} COMP-1 VALUE</code><input type="range" min="${d.min}" max="${d.max}" step="${(d.max - d.min) / 100}" value="${v}"><output>${(+v).toFixed(2)}</output>`;
    const input = label.querySelector('input'), out = label.querySelector('output');
    input.addEventListener('input', () => { stage.turn(d.name, +input.value); turned.set(d.name, +input.value); out.textContent = (+input.value).toFixed(2); });
    box.append(label);
  }
}
const turned = new Map();

/* ---- the robot behind the title (and, for the tests, in front of it) */
const robots = new WeakMap();
let autoplay = false;
function drive(e, dt) {
  const s = e.state;
  if (s.mode !== 'playing' || !s.piece || s.ejecting) return;
  let r = robots.get(e);
  if (!r) robots.set(e, r = { plan: null, key: null, clock: 0 });
  const key = s.piece.line + s.piece.seed;
  if (key !== r.key) { r.key = key; r.plan = plan(e); r.clock = e === demo ? -250 : -40; }
  r.clock += dt;
  if (r.clock < (e === demo ? 90 : 30)) return;
  r.clock = 0;
  if (shouldPad(e)) { e.pad(); return; }
  step(e, r.plan);
}

/* ---- the loop */
let last = performance.now(), clock = 0, frames = 0, frozen = params.has('still');
// A GPU that can't keep up draws fewer pixels: the average frame decides, every second.
let slowSum = 0, slowN = 0;
function adapt(ms) {
  slowSum += ms; slowN++;
  if (slowSum < 1000 || slowN < 4) return;
  const avg = slowSum / slowN; slowSum = 0; slowN = 0;
  if (avg > 24 && stage.scale > 0.5) stage.scale = Math.max(0.5, stage.scale - 0.25);
  else if (avg < 12 && stage.scale < 1) stage.scale = Math.min(1, stage.scale + 0.25);
}
function frame(now) {
  const raw = now - last, dt = Math.min(50, raw); last = now;
  adapt(raw);
  if (!frozen) {
    clock += dt / 1000;
    if (engine === demo) {
      if (demo.state.mode === 'over') { demo = createEngine({ levels, rules: newRules(), seed: (Math.random() * 1e9) | 0 }); demo.start(1); engine = demo; demo.events.length = 0; showBook(); }
      drive(demo, dt);
    } else if (autoplay) drive(game, dt);
    // the held direction repeats
    if (engine === game && lastDir && game.state.mode === 'playing') {
      dirTimer += dt;
      while (dirTimer >= ARR) { actions[lastDir](); dirTimer -= ARR; }
    }
    if (engine === game && game.state.mode === 'closing') game.tickClosing(dt);
    engine.tick(dt, { soft: engine === game && soft });
    if (engine === demo && demo.state.mode === 'closing') demo.tickClosing(dt);
    for (const ev of engine.events.splice(0)) handle(ev);
    if (engine !== demo) demo.events.length = 0;
    // sparks
    const t = dt / 1000;
    for (const k of sparks) { k.vy += k.grav * t; k.x += k.vx * t; k.y += k.vy * t; k.vx *= 1 - 1.2 * t; k.life -= k.decay * t; }
    for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].life <= 0) sparks.splice(i, 1);
    shake = Math.max(0, shake - dt / 260);
    const ratio = canvas.width / Math.max(1, canvas.clientWidth);
    shakeX = (Math.random() - 0.5) * shake * 18 * ratio; shakeY = (Math.random() - 0.5) * shake * 12 * ratio;
    if (toastTimer > 0 && (toastTimer -= dt) <= 0) $('toast').classList.remove('on');
    if (bannerTimer > 0 && (bannerTimer -= dt) <= 0) $('banner').classList.add('hidden');
  }
  const s = engine.state;
  const highest = s.cells.reduce((h, row, r) => row.some(Boolean) ? r + 1 : h, 0);
  tables();
  const p = s.piece;
  stage.frame({
    CLOCK: clock, LRECL: s.lrecl, DEPTH, 'SHAKE-X': shakeX, 'SHAKE-Y': shakeY, 'BYTE-SHAPE': SHAPE,
    DANGER: highest >= DEPTH - 4 ? 1 : 0, ENDED: s.mode === 'over' ? s.ended : 0, OPENING: s.opening,
    'DROP-AT': s.drop.at, 'DROP-BY': s.drop.by, 'LEVEL-HUE': s.level * 1.3,
    'PIECE-COL': p?.col ?? -99, 'PIECE-ROW': p?.row ?? -99, 'PIECE-WIDTH': p?.width ?? 0, 'PIECE-REDEFINES': p?.redefines ? 1 : 0,
    'GHOST-ROW': p && p.ghost < p.row - 0.01 ? p.ghost : -99, 'PIECE-FLASH': p?.flash ?? 0,
    LETTERS, 'PIECE-LABEL': (p?.line ?? '').toUpperCase().slice(0, 48).padEnd(48, ' '), DATASET: dataset, PIECE: pieceData, 'RECORD-TABLE': recordData, 'SPARK-TABLE': sparkData,
  });
  hud();
  frames++;
  requestAnimationFrame(frame);
}
showBook();
log(`IEF236I ALLOC. FOR SLACK STEP1`, 'info');
requestAnimationFrame(frame);

/* ---- for the tests in tools/, and for anyone curious */
globalThis.slack = {
  get engine() { return engine; }, get game() { return game; }, get frames() { return frames; },
  begin, press, release, freeze(on = true) { frozen = on; }, stage, get scale() { return stage.scale; }, autoplay(on = true) { autoplay = on; },
  /** Set up a game in a known state, for screenshots. */
  arrange(setup) { begin(); game.arrange(setup); showBook(); for (const ev of game.events.splice(0)) handle(ev); },
};
document.documentElement.dataset.ready = 'yes';
