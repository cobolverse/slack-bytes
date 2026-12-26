// The game, without a screen: the dataset, the falling field, the rules. It runs the
// same in a browser and in Node. The rules themselves are COBOL (cobol/RULES.cob), which
// the page compiles with cobgl's JavaScript back end and hands to createEngine.

import { catalog, makePiece, setUsage, source, rng, CLASS_CODE } from './pieces.js';
import { valid } from './copybook.js';

export const DEPTH = 18;
const LOCK_MS = 480, LOCK_RESETS = 14;
const ABENDS_ALLOWED = 3;

/** How fast fields fall, in records a second, on a level counted from 1. */
export const gravity = level => Math.min(22, 1.05 * 1.19 ** (level - 1));

export function createEngine({ levels, rules, seed = Date.now() }) {
  const random = rng(seed);
  const books = levels.map(l => ({ ...l, ...catalog(l.text, l.lrecl) }));
  let s, ids = 0;
  const events = [];
  const emit = (type, data = {}) => events.push({ type, ...data });

  /* ---- the COBOL rules */
  function ask(op, fill) {
    const L = rules.L;
    L.OP = op; L.LRECL = s.lrecl; L.ROWS = DEPTH;
    fill(L);
    rules.RUN();
    return L;
  }
  function loadStorage(L) {
    L.TAKEN.fill(0);
    for (let r = 0; r < DEPTH; r++) for (let c = 0; c < s.lrecl; c++) if (s.cells[r][c]) L.TAKEN[r * 32 + c] = 1;
  }
  /** The row (from 0) a piece would rest on at this column. */
  function landing(piece, col) {
    return ask(1, L => {
      loadStorage(L);
      L.PIECE_COL = col + 1; L.PIECE_WIDTH = piece.width; L.PIECE_REDEFINES = piece.redefines ? 1 : 0;
    }).LAND_ROW - 1;
  }

  /* ---- pieces */
  function bag(book) {
    // every field once (OCCURS fields more often), shuffled; REDEFINES now and then
    const out = [];
    for (const f of book.fields) for (let i = 0; i < f.weight; i++) out.push(f);
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    if (book.redefines.length) {
      // about one in six, never two in a row, never first
      const n = Math.max(1, Math.round(out.length / 5));
      for (let i = 0; i < n; i++) {
        const r = book.redefines[Math.floor(random() * book.redefines.length)];
        for (let tries = 0; tries < 8; tries++) {
          const at = 2 + Math.floor(random() * (out.length - 1));
          if (out[at - 1]?.leaves || out[at]?.leaves) continue;
          out.splice(at, 0, r);
          break;
        }
      }
    }
    return out;
  }
  function drawEntry() {
    if (!s.bag.length) s.bag = bag(s.book);
    return s.bag.shift();
  }
  function fresh(entry) {
    const p = makePiece(entry, random);
    p.seed = random();
    p.line = source(p);
    return p;
  }

  /* ---- levels and games */
  function start(levelNo = 1) {
    s = {
      mode: 'playing', level: levelNo, score: 0, abends: 0, streak: 0, best: s?.best ?? 0,
      written: 0, totalWritten: 0, time: 0, ended: 0, message: null, lastWrite: null,
      drops: 0, overlays: 0, pads: 0,
    };
    openLevel(levelNo);
    emit('start');
  }
  function openLevel(levelNo) {
    const book = books[(levelNo - 1) % books.length];
    Object.assign(s, {
      level: levelNo, book, lrecl: book.lrecl, written: 0, target: book.records + 2 * Math.floor((levelNo - 1) / books.length),
      cells: Array.from({ length: DEPTH }, () => Array(book.lrecl).fill(null)),
      fields: new Map(), bag: [], next: [], piece: null, opening: 0, flash: new Float32Array(DEPTH), bad: new Float32Array(DEPTH),
      drop: { at: 0, by: 0 }, ejecting: null, lock: null,
    });
    for (let i = 0; i < 3; i++) s.next.push(fresh(drawEntry()));
    spawn();
    emit('level', { level: levelNo, dataset: book.dataset });
  }
  function spawn() {
    const p = s.next.shift();
    s.next.push(fresh(drawEntry()));
    p.col = Math.max(0, Math.floor((s.lrecl - p.width) / 2));
    p.row = DEPTH - 1;
    p.lockMs = 0; p.resets = 0; p.flash = 0;
    s.piece = p;
    p.ghost = landing(p, p.col);
    if (p.ghost > DEPTH - 1) end('SB37', 'The dataset is out of space.');
  }

  function end(code, why) {
    s.mode = 'over'; s.code = code; s.why = why;
    s.best = Math.max(s.best, s.score);
    emit('over', { code, why });
  }

  /* ---- moving */
  const fits = (p, col) => col >= 0 && col + p.width <= s.lrecl && landing(p, col) <= p.row + 1e-6;
  function move(dx) {
    const p = s.piece;
    if (s.mode !== 'playing' || !p || s.ejecting) return false;
    if (!fits(p, p.col + dx)) { emit('wall'); return false; }
    p.col += dx; p.ghost = landing(p, p.col);
    touched(p);
    emit('move');
    return true;
  }
  function touched(p) {
    if (p.row <= p.ghost + 1e-6 && p.resets < LOCK_RESETS) { p.lockMs = 0; p.resets++; }
    if (p.row > p.ghost) p.lockMs = 0;
  }
  /** Turn a numeric field to its next USAGE: DISPLAY, COMP-3, COMP. It changes width. */
  function turn() {
    const p = s.piece;
    if (s.mode !== 'playing' || !p || s.ejecting) return false;
    if (p.usages.length < 2) { emit('refuse', { why: `${p.name} is ${p.parts[0].pic.replace('PIC ', 'PIC ')}: it has no USAGE to change.` }); return false; }
    const k = (p.usage + 1) % p.usages.length;
    const q = { ...setUsage(p, k), col: p.col, row: p.row, lockMs: p.lockMs, resets: p.resets, seed: p.seed, flash: 1 };
    q.line = source(q);
    for (const dx of [0, -1, -2, -3, -4, -5, -6, -7, -8, 1, 2]) {
      const col = Math.min(p.col + dx, s.lrecl - q.width);
      if (fits(q, col)) {
        q.col = col; q.ghost = landing(q, col);
        s.piece = q; touched(q);
        emit('usage', { width: q.width, usage: q.usages[k] });
        return true;
      }
    }
    emit('refuse', { why: `As ${q.usages[k]}, ${p.name} would be ${q.width} bytes, and there is no room for it here.` });
    return false;
  }
  /** Write the lowest record now, its free bytes padded with spaces: slack. It has to be
   *  at least three quarters data. */
  const PAD_SHARE = 0.75;
  function padRow() {
    for (let r = 0; r < DEPTH; r++) { const n = s.cells[r].filter(Boolean).length; if (n) return { r, n }; }
    return null;
  }
  function pad() {
    if (s.mode !== 'playing' || s.ejecting || !s.piece) return false;
    const low = padRow();
    if (!low) { emit('refuse', { why: 'There is no record to pad yet.' }); return false; }
    const need = Math.ceil(s.lrecl * PAD_SHARE);
    if (low.n < need) { emit('refuse', { why: `Only ${low.n} of ${s.lrecl} bytes are data. Padding needs ${need}.` }); return false; }
    const slack = s.lrecl - low.n;
    for (let c = 0; c < s.lrecl; c++) if (!s.cells[low.r][c]) s.cells[low.r][c] = { byte: 0x20, cls: 0, owner: 0, under: 0, first: true, last: true, shared: false, seed: 0, slack: true };
    s.pads++;
    emit('pad', { row: low.r, slack });
    write(low.r, slack);
    return true;
  }
  function hardDrop() {
    const p = s.piece;
    if (s.mode !== 'playing' || !p || s.ejecting) return;
    const fell = p.row - p.ghost;
    p.row = p.ghost;
    emit('slam', { from: p.ghost + fell, row: p.ghost, col: p.col, width: p.width, fell });
    lock();
  }

  /* ---- landing */
  function lock() {
    const p = s.piece, r = p.ghost;
    s.drops++;
    const shared = [];
    for (const part of p.parts) {
      const id = ++ids;
      const field = { id, row: r, start: p.col + part.at, length: part.bytes.length, cls: part.cls, signed: part.signed, name: part.name, pic: part.pic, redefines: !!p.redefines, seed: p.seed, bytes: part.bytes.slice() };
      s.fields.set(id, field);
      part.bytes.forEach((b, i) => {
        const c = field.start + i, old = s.cells[r][c];
        if (old) shared.push(old.owner);
        s.cells[r][c] = { byte: b, cls: CLASS_CODE[part.cls], owner: id, under: old ? old.owner : 0, first: i === 0, last: i === part.bytes.length - 1, shared: !!old, seed: p.seed };
      });
    }
    if (p.redefines) s.overlays++;
    const bad = mark(r);
    emit(p.redefines && shared.length ? 'overlay' : 'land', { row: r, col: p.col, width: p.width, parts: p.parts, piece: p, bad });
    s.piece = null;
    const full = s.cells[r].every(Boolean);
    if (full) write(r);
    else { if (s.streak) emit('streak-lost', { streak: s.streak }); s.streak = 0; spawn(); }
  }

  /** The fields in a record, with the bytes that are in their storage now. */
  function fieldsIn(r) {
    const out = [];
    for (const f of s.fields.values()) if (f.row === r) {
      const bytes = [];
      for (let i = 0; i < f.length; i++) bytes.push(s.cells[r][f.start + i]?.byte ?? 0x20);
      out.push({ ...f, now: bytes });
    }
    return out.sort((a, b) => a.start - b.start || a.redefines - b.redefines);
  }
  /** Mark bytes of fields that no longer hold what their PICTURE says. */
  function mark(r) {
    let bad = 0;
    for (const cell of s.cells[r]) if (cell) cell.bad = false;
    for (const f of fieldsIn(r)) {
      if (valid(f.cls, f.now, f.signed)) continue;
      bad++;
      for (let i = 0; i < f.length; i++) { const cell = s.cells[r][f.start + i]; if (cell) cell.bad = true; }
    }
    return bad;
  }

  function write(r, slack = 0) {
    const list = fieldsIn(r);
    const L = ask(2, L => {
      list.forEach((f, i) => { L.FIELD_START[i] = f.start + 1; L.FIELD_LENGTH[i] = f.length; L.FIELD_CLASS[i] = CLASS_CODE[f.cls]; L.FIELD_SIGNED[i] = f.signed ? 1 : 0; });
      for (let c = 0; c < s.lrecl; c++) L.RECORD_BYTE[c] = s.cells[r][c].byte;
      L.FIELD_COUNT = list.length; L.REDEFINES_COUNT = list.filter(f => f.redefines).length;
      L.STREAK = s.streak + 1; L.LEVEL_NO = s.level; L.SLACK_BYTES = slack;
    });
    const bytes = s.cells[r].map(c => c.byte);
    if (L.BAD_FIELD > 0) {
      const f = list[L.BAD_FIELD - 1];
      s.abends++; s.streak = 0;
      s.lastWrite = { ok: false, row: r, bytes, fields: list, bad: f, at: L.BAD_BYTE - 1, level: s.level, dataset: s.book.dataset };
      s.ejecting = { row: r, ms: 0, length: 1100, ok: false };
      emit('abend', { row: r, field: f, at: L.BAD_BYTE - 1, abends: s.abends, bytes });
    } else {
      if (slack) s.streak = 0; else s.streak++;
      s.written++; s.totalWritten++;
      s.score += L.POINTS;
      s.lastWrite = { ok: true, row: r, bytes, fields: list, points: L.POINTS, streak: s.streak, slack, level: s.level, dataset: s.book.dataset, number: s.totalWritten };
      s.ejecting = { row: r, ms: 0, length: slack ? 520 : 420, ok: true };
      emit('write', { row: r, points: L.POINTS, streak: s.streak, slack, bytes, fields: list });
    }
  }
  function eject(r) {
    for (const [id, f] of s.fields) { if (f.row === r) s.fields.delete(id); else if (f.row > r) f.row--; }
    s.cells.splice(r, 1);
    s.cells.push(Array(s.lrecl).fill(null));
    s.drop = { at: r, by: 1 };
    s.flash[r] = 0; s.bad[r] = 0;
    s.flash.copyWithin(r, r + 1); s.bad.copyWithin(r, r + 1);
    s.flash[DEPTH - 1] = 0; s.bad[DEPTH - 1] = 0;
  }

  /* ---- time */
  function tick(ms, { soft = false } = {}) {
    if (!s) return;
    s.time += ms;
    s.opening = Math.min(1, s.opening + ms / 450);
    s.drop.by = Math.max(0, s.drop.by - ms / 90);
    for (let r = 0; r < DEPTH; r++) { s.flash[r] = Math.max(0, s.flash[r] - ms / 500); }
    if (s.mode === 'over') { s.ended = Math.min(1, s.ended + ms / 900); return; }
    if (s.mode !== 'playing') return;
    if (s.ejecting) {
      const e = s.ejecting;
      e.ms += ms;
      if (e.ok) s.flash[e.row] = 1 - e.ms / e.length * 0.4;
      else s.bad[e.row] = 0.6 + 0.4 * Math.sin(e.ms / 40);
      if (e.ms >= e.length) {
        s.ejecting = null;
        eject(e.row);
        if (!e.ok && s.abends >= ABENDS_ALLOWED) return end('S0C7', 'Too many data exceptions. The operator cancelled the job.');
        if (e.ok && s.written >= s.target) { s.mode = 'closing'; s.closing = 0; emit('close', { dataset: s.book.dataset, level: s.level }); return; }
        if (s.piece) s.piece.ghost = landing(s.piece, s.piece.col);
        else spawn();
      }
      return;
    }
    const p = s.piece;
    if (!p) return;
    p.flash = Math.max(0, p.flash - ms / 160);
    const speed = soft ? Math.max(gravity(s.level), 26) : gravity(s.level);
    if (p.row > p.ghost) {
      const before = p.row;
      p.row = Math.max(p.ghost, p.row - speed * ms / 1000);
      if (soft && Math.floor(before) !== Math.floor(p.row)) { s.score += 1; emit('soft'); }
      if (p.row <= p.ghost) p.lockMs = 0;
    } else {
      p.lockMs += ms * (soft ? 3 : 1);
      if (p.lockMs >= LOCK_MS) lock();
    }
  }
  function tickClosing(ms) {
    if (s.mode !== 'closing') return;
    s.closing += ms;
    s.opening = Math.max(0, 1 - s.closing / 600);
    if (s.closing > 1600) { s.mode = 'playing'; openLevel(s.level + 1); }
  }

  /* ---- for tests and screenshots: put the game in a state */
  function arrange({ level = 1, rows = [], next = null, piece = null, abends = 0, score = 0 } = {}) {
    start(level);
    s.abends = abends; s.score = score;
    // rows: lists of [fieldName, usageIndex, col, values?] from the bottom
    rows.forEach((row, r) => {
      for (const [name, usage = 0, col, values] of row) {
        const entry = [...s.book.fields, ...s.book.redefines].find(e => (e.item?.name ?? e.name) === name);
        if (!entry) throw new Error(`No field ${name} in ${s.book.file}`);
        const p = { ...makePiece(entry, random, usage, values), seed: random() };
        p.col = col; p.ghost = r; p.row = r; s.piece = p;
        const saved = s.next;
        lockQuiet(p, r);
        s.next = saved;
      }
    });
    if (next) s.next = next.map(n => fresh([...s.book.fields, ...s.book.redefines].find(e => (e.item?.name ?? e.name) === n)));
    if (piece) {
      const entry = [...s.book.fields, ...s.book.redefines].find(e => (e.item?.name ?? e.name) === piece.name);
      let p = fresh(entry);
      if (!p.redefines) p = { ...setUsage(p, piece.usage ?? 0), seed: p.seed, line: null };
      p.line = source(p);
      p.col = piece.col; p.row = piece.row ?? DEPTH - 1; p.lockMs = 0; p.resets = 0; p.flash = 0;
      p.ghost = landing(p, p.col); s.piece = p;
    } else spawn();
    events.length = 0;
  }
  function lockQuiet(p, r) {
    for (const part of p.parts) {
      const id = ++ids;
      s.fields.set(id, { id, row: r, start: p.col + part.at, length: part.bytes.length, cls: part.cls, signed: part.signed, name: part.name, pic: part.pic, redefines: !!p.redefines, seed: p.seed, bytes: part.bytes.slice() });
      part.bytes.forEach((b, i) => {
        const c = p.col + part.at + i, old = s.cells[r][c];
        s.cells[r][c] = { byte: b, cls: CLASS_CODE[part.cls], owner: id, under: old ? old.owner : 0, first: i === 0, last: i === part.bytes.length - 1, shared: !!old, seed: p.seed };
      });
    }
    mark(r);
  }

  /** What would this piece do where it is now? Which of the bytes it lands on would go bad. */
  function preview(p = s?.piece, r = p?.ghost) {
    if (!p || !p.redefines) return [];
    const out = [];
    if (r < 0 || r >= DEPTH) return out;
    const bytes = s.cells[r].map(c => c?.byte);
    p.parts.forEach(part => part.bytes.forEach((b, i) => { bytes[p.col + part.at + i] = b; }));
    for (const f of s.fields.values()) if (f.row === r) {
      const now = []; for (let i = 0; i < f.length; i++) now.push(bytes[f.start + i] ?? 0x20);
      if (!valid(f.cls, now, f.signed)) for (let i = 0; i < f.length; i++) { const c = f.start + i; if (c >= p.col && c < p.col + p.width) out.push(c - p.col); }
    }
    return out;
  }

  return {
    /** For a robot: the row this piece (turned to usage k) would land on at a column, and how many bytes it would spoil. */
    tryAt(k, col) {
      const p = s.piece;
      const q = k === p.usage ? p : setUsage(p, k);
      if (col < 0 || col + q.width > s.lrecl) return null;
      const row = landing(q, col);
      const spoiled = q.redefines ? preview({ ...q, col }, row).length : 0;
      return { row, width: q.width, spoiled };
    },
    widthOf: (entry, usage) => entry.leaves ? entry.size : setUsage(makePiece(entry, () => 0.5), entry.usages.indexOf(usage)).width,
    padNeed: () => Math.ceil((s?.lrecl ?? 0) * PAD_SHARE), padRow: () => padRow(),
    get state() { return s; }, events, start, move, turn, hardDrop, pad, tick, tickClosing, arrange, preview, landing: (p, c) => landing(p, c), books,
    pause() { if (s?.mode === 'playing') s.mode = 'paused'; else if (s?.mode === 'paused') s.mode = 'playing'; },
  };
}
