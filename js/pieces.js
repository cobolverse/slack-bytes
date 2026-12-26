// The levels, and the pieces they drop: every field of a real copybook, sized as
// GnuCOBOL lays it out. A piece is one or more parts; a REDEFINES group is a piece
// whose parts are its subfields.

import { parse, layOut, walk, encode, dataClass, picText, itemBytes, readPic, BINARY, PACKED } from './copybook.js';

export const LEVELS = [
  { file: 'LEDGER.cpy', dataset: 'LEDGER.MASTER', lrecl: 16, records: 6, from: 'cobrewind examples/ledger.cbl' },
  { file: 'CUSTOMER.cpy', dataset: 'CUST.MASTER', lrecl: 24, records: 8, from: 'cobls site/customer.cbl' },
  { file: 'PAYROLL.cpy', dataset: 'PAYROLL.QTR4', lrecl: 32, records: 8, from: 'punchcard examples/payroll.cbl' },
  { file: 'LAYOUT.cpy', dataset: 'LAYOUT.PROBE', lrecl: 28, records: 10, from: 'cobls tests/corpus/layout.cbl' },
];

/** A small random number source, so that a seed gives the same game. */
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

const PEOPLE = ['GRACE HOPPER', 'JEAN SAMMET', 'BOB BEMER', 'MARY HAWES', 'HOWARD BROMBERG', 'BETTY HOLBERTON', 'GERTRUDE TIERNEY', 'NORA MOSER', 'CHARLES PHILLIPS', 'ROY NUTT'];
const WORDS = ['ACME', 'BATCH', 'IEFBR14', 'SYSIN', 'SYSOUT', 'DFHCOMM', 'TAPE', 'VSAM', 'KSDS', 'JES2', 'CICS', 'SPOOL', 'IPL', 'DASD', 'REEL', 'CARD'];

/** A value that a field could hold: names in names, money in money. */
export function sample(item, random) {
  const name = item.name;
  const info = item.info;
  if (info.kind === 'alnum') {
    const n = info.length;
    if (/STATUS/.test(name) && n === 1) return random() < 0.7 ? 'A' : 'I';
    if (/NAME/.test(name)) { const p = PEOPLE[Math.floor(random() * PEOPLE.length)]; return n >= p.length ? p : p.split(' ').pop().slice(0, n); }
    if (/YEAR/.test(name)) return String(2020 + Math.floor(random() * 7));
    if (/RAISE/.test(name)) return (1 + random() * 6).toFixed(2);
    if (n <= 2) return ['OK', 'NY', 'WA', 'CA', 'OH', 'TX', 'IL'][Math.floor(random() * 7)].slice(0, n);
    const fit = WORDS.filter(w => w.length <= n);
    return fit[Math.floor(random() * fit.length)] ?? 'X'.repeat(n);
  }
  const intDigits = info.digits - info.scale;
  if (/YEAR|YYYY/.test(name) && info.digits === 4) return 2020 + Math.floor(random() * 7);
  if (/MONTH$|-MM$/.test(name) && info.digits === 2) return 1 + Math.floor(random() * 12);
  if (/DAY$|-DD$/.test(name) && info.digits === 2) return 1 + Math.floor(random() * 28);
  if (/SINCE$|DATE$/.test(name) && info.digits === 8) return 20200101 + Math.floor(random() * 7) * 10000 + Math.floor(random() * 12) * 100 + Math.floor(random() * 28);
  // most of the digits, so the bytes look busy
  const top = 10 ** Math.min(intDigits, 7);
  let v = Math.floor(random() * top);
  if (info.scale) v += Math.floor(random() * 10 ** info.scale) / 10 ** info.scale;
  if (info.signed && random() < 0.3) v = -v;
  return v;
}

/** The usages a numeric field can take, in the order the usage key turns through them. */
export function usages(item) {
  if (item.info.kind !== 'numeric') return [item.usage ?? 'DISPLAY'];
  const own = item.usage ?? 'DISPLAY';
  const family = u => PACKED.has(u) ? 'P' : BINARY.has(u) ? 'B' : 'D';
  const out = [own];
  for (const u of ['DISPLAY', 'COMP-3', 'COMP']) if (!out.some(o => family(o) === family(u))) out.push(u);
  return out;
}

const CLASS_CODE = { text: 1, zoned: 2, packed: 3, binary: 4 };
export { CLASS_CODE };

/** One part of a piece: a field at an offset in the piece, with its bytes. */
function part(item, usage, at, value) {
  const it = { ...item, usage, info: item.info };
  const bytes = encode(it, value);
  return { name: item.name, usage, at, bytes, cls: dataClass(it), signed: item.info.signed, pic: picText(it), value, item };
}

/** What a level's copybook gives: the fields to drop and the REDEFINES to drop over them. */
export function catalog(text, lrecl) {
  const roots = layOut(parse(text));
  const fields = [], redefines = [];
  walk(roots, (it, path) => {
    const under = path.some(p => p.redefines) || it.redefines;
    const occurs = path.reduce((n, p) => n * p.occurs, it.occurs);
    if (it.redefines && it.size <= lrecl && !it.children.some(c => c.children.length)) {
      // a whole REDEFINES that fits is one piece
      const leaves = it.children.length ? it.children : [it];
      redefines.push({ name: it.name, of: it.redefines, size: it.size, leaves: leaves.map(l => ({ item: l, at: l.offset - it.offset })), weight: 1 });
      return;
    }
    if (it.children.length) {
      // a REDEFINES group too big for a record: its occurrence groups, if they fit
      if (under && it.occurs > 1 && it.size <= lrecl && it.children.every(c => !c.children.length)) {
        redefines.push({ name: it.name, of: path.find(p => p.redefines)?.redefines ?? it.redefines, size: it.size, leaves: it.children.map(l => ({ item: l, at: l.offset - it.offset })), weight: 1 });
      }
      return;
    }
    if (it.name === 'FILLER') return;
    if (under) {
      if (path.some(p => p.redefines && p.size <= lrecl)) return;         // part of a REDEFINES piece already
      if (path.some(p => p.occurs > 1 && p.size <= lrecl)) return;
      if (it.size <= lrecl) redefines.push({ name: it.name, of: (it.redefines ?? path.find(p => p.redefines)?.redefines), size: it.size, leaves: [{ item: it, at: 0 }], weight: 1 });
      return;
    }
    const fit = usages(it).filter(u => itemBytes(it.info, u, it.separate) <= lrecl);
    if (fit.length) fields.push({ item: it, usages: fit, weight: Math.min(occurs, 3) });
  });
  return { roots, fields, redefines };
}

/** A piece ready to drop: a field (or a REDEFINES) with values in it. */
export function makePiece(entry, random, usage = null, values = null) {
  if (entry.leaves) {
    const vals = values ?? entry.leaves.map(l => sample(l.item, random));
    const parts = entry.leaves.map((l, i) => part(l.item, l.item.usage ?? 'DISPLAY', l.at, vals[i]));
    return { entry, redefines: entry.of, name: entry.name, width: entry.size, parts, values: vals, usages: [null], usage: 0 };
  }
  const item = entry.item;
  const list = entry.usages ?? usages(item);
  const value = values?.[0] ?? sample(item, random);
  const piece = { entry, redefines: null, name: item.name, usages: list, usage: 0, values: [value] };
  return setUsage(piece, usage ?? 0);
}

/** Turn a numeric piece to another usage: its width and its bytes change, as they would in storage. */
export function setUsage(piece, k) {
  const item = piece.entry.item;
  const usage = piece.usages[k];
  const p = part(item, usage, 0, piece.values[0]);
  return { ...piece, usage: k, width: p.bytes.length, parts: [p] };
}

/** The COBOL line a piece came from, as the queue shows it. */
export function source(piece) {
  if (piece.redefines) {
    if (piece.parts.length === 1) return `${piece.name} REDEFINES ${piece.redefines} ${piece.parts[0].pic}`;
    return `${piece.name} REDEFINES ${piece.redefines}`;
  }
  return `${piece.name} ${piece.parts[0].pic}`;
}

export { readPic };
