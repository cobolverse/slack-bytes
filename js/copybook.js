// Copybooks: read the DATA DIVISION entries of a copybook, lay them out byte for byte
// as GnuCOBOL 3.2 does with its default configuration, and turn values into the
// bytes GnuCOBOL would store. tools/check-layout.mjs holds all of this to GnuCOBOL.
//
// It knows what the copybooks in copybooks/ use: PIC X, A, 9, S, V, P, the edited
// symbols Z $ , . and insertion 0 B /, USAGE DISPLAY, COMP, BINARY, COMP-4, COMP-5,
// COMP-3 and PACKED-DECIMAL, REDEFINES, OCCURS, SIGN SEPARATE, and level 88s.

const BINARY = new Set(['COMP', 'COMPUTATIONAL', 'BINARY', 'COMP-4', 'COMPUTATIONAL-4', 'COMP-5', 'COMPUTATIONAL-5']);
const PACKED = new Set(['COMP-3', 'COMPUTATIONAL-3', 'PACKED-DECIMAL']);
const USAGES = new Set([...BINARY, ...PACKED, 'DISPLAY']);
const CLAUSES = new Set([...USAGES, 'PIC', 'PICTURE', 'USAGE', 'REDEFINES', 'OCCURS', 'VALUE', 'VALUES', 'SIGN', 'IS', 'SYNC', 'SYNCHRONIZED', 'JUSTIFIED', 'BLANK']);

/** The source text of a fixed-format copybook, as a list of entries ending in a period. */
function sentences(text) {
  const body = text.split(/\r?\n/).map(line => {
    const indicator = line[6];
    if (indicator === '*' || indicator === '/') return '';
    let code = line.slice(7, 72);
    const inline = code.indexOf('*>');
    if (inline >= 0) code = code.slice(0, inline);
    return code;
  }).join(' ');
  const out = [];
  let cur = '', quote = null;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quote) { cur += c; if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; cur += c; continue; }
    if (c === '.' && (i + 1 >= body.length || /\s/.test(body[i + 1]))) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function words(s) {
  const out = [];
  const re = /"[^"]*"|'[^']*'|\S+/g;
  let m;
  while ((m = re.exec(s))) out.push(m[0]);
  return out;
}

/** PIC 9(5)V99 to 99999V99. */
export function expandPic(pic) {
  return pic.toUpperCase().replace(/(.)\((\d+)\)/g, (_, c, n) => c.repeat(+n));
}

/** What a picture holds. `digits` counts the 9s a number keeps; `scale` the ones after V. */
export function readPic(pic) {
  const p = expandPic(pic);
  const signed = p.startsWith('S');
  const body = signed ? p.slice(1) : p;
  if (/[XA]/.test(body)) return { kind: 'alnum', length: body.length, signed: false, digits: 0, scale: 0, pic: p };
  if (/^[9VP]+$/.test(body)) {
    const v = body.indexOf('V');
    const digits = (body.match(/9/g) || []).length;
    const scale = v < 0 ? 0 : (body.slice(v + 1).match(/9/g) || []).length;
    return { kind: 'numeric', length: digits, signed, digits, scale, pic: p };
  }
  // edited: every symbol is a byte, but V and P aren't stored
  const length = body.replace(/[VP]/g, '').length;
  const v = body.indexOf('.');
  const digitish = c => c === '9' || c === 'Z' || c === '*';
  const intPart = v < 0 ? body : body.slice(0, v), frac = v < 0 ? '' : body.slice(v + 1);
  const floats = (intPart.match(/\$/g) || []).length;
  const digits = [...intPart].filter(digitish).length + Math.max(0, floats - 1) + [...frac].filter(digitish).length;
  const scale = [...frac].filter(digitish).length;
  return { kind: 'edited', length, signed: false, digits, scale, pic: p };
}

export function binaryBytes(digits) {
  return digits <= 2 ? 1 : digits <= 4 ? 2 : digits <= 9 ? 4 : 8;
}

/** Bytes an elementary item takes, for a picture and a usage. */
export function itemBytes(pic, usage = 'DISPLAY', separate = false) {
  const p = typeof pic === 'string' ? readPic(pic) : pic;
  if (p.kind !== 'numeric') return p.length;
  if (PACKED.has(usage)) return (p.digits >> 1) + 1;
  if (BINARY.has(usage)) return binaryBytes(p.digits);
  return p.digits + (separate ? 1 : 0);
}

/** Read the entries of a copybook into a tree of { level, name, pic, usage, occurs, redefines, children }. */
export function parse(text) {
  const roots = [], stack = [];
  for (const s of sentences(text)) {
    const w = words(s);
    if (!/^\d+$/.test(w[0])) throw new Error(`Expected a level number: ${s}`);
    const level = +w[0];
    if (level === 88 || level === 66 || level === 78) continue;
    const it = { level, name: 'FILLER', pic: null, usage: null, occurs: 1, redefines: null, separate: false, value: null, children: [] };
    let i = 1;
    if (w[1] && !CLAUSES.has(w[1].toUpperCase())) { it.name = w[1].toUpperCase(); i = 2; }
    for (; i < w.length; i++) {
      const k = w[i].toUpperCase();
      if (k === 'PIC' || k === 'PICTURE') { i++; if (w[i]?.toUpperCase() === 'IS') i++; it.pic = w[i]; }
      else if (k === 'USAGE') { i++; if (w[i]?.toUpperCase() === 'IS') i++; it.usage = w[i].toUpperCase(); }
      else if (USAGES.has(k)) it.usage = k;
      else if (k === 'REDEFINES') it.redefines = w[++i].toUpperCase();
      else if (k === 'OCCURS') { it.occurs = +w[++i]; if (w[i + 1]?.toUpperCase() === 'TIMES') i++; }
      else if (k === 'VALUE' || k === 'VALUES') { i++; if (/^(IS|ARE)$/i.test(w[i])) i++; it.value = w[i]; }
      else if (k === 'SEPARATE') it.separate = true;
      else if (k === 'INDEXED') { i++; if (w[i]?.toUpperCase() === 'BY') i++; }
    }
    while (stack.length && stack.at(-1).level >= level) stack.pop();
    (stack.length ? stack.at(-1).children : roots).push(it);
    if (level !== 77) stack.push(it);
  }
  return roots;
}

/** Give every item its offset and size in bytes, as GnuCOBOL lays them out. Returns the 01s. */
export function layOut(roots) {
  function place(it, at, usage) {
    it.usage = it.usage ?? usage;
    it.offset = at;
    if (it.children.length) {
      let end = at, next = at;
      for (const c of it.children) {
        const base = c.redefines ? it.children.find(s => s.name === c.redefines).offset : next;
        place(c, base, it.usage);
        if (!c.redefines) next = base + c.size * c.occurs;
        end = Math.max(end, c.offset + c.size * c.occurs);
      }
      it.size = end - at;
    } else {
      it.info = readPic(it.pic);
      it.size = itemBytes(it.info, it.usage ?? 'DISPLAY', it.separate);
    }
    return it;
  }
  let at = 0;
  for (const r of roots) {
    if (r.redefines) place(r, roots.find(s => s.name === r.redefines).offset, null);
    else { place(r, at, null); at += r.size * r.occurs; }
  }
  return roots;
}

export function walk(items, fn, path = []) {
  for (const it of items) { fn(it, path); walk(it.children, fn, [...path, it]); }
}

/* ---- values to bytes */

const ascii = s => [...s].map(c => c.charCodeAt(0));

/** The digits of a number held at a scale, as a whole number: 12.34 at scale 2 is 1234. */
const whole = (v, scale) => Math.round(Math.abs(v) * 10 ** scale);

export function encodeDisplay(v, digits, scale, signed) {
  const n = String(whole(v, scale) % 10 ** digits).padStart(digits, '0');
  const b = ascii(n);
  if (signed && v < 0) b[b.length - 1] += 0x40;          // GnuCOBOL, ASCII: -5 is 'u'
  return b;
}

export function encodePacked(v, digits, scale, signed) {
  const bytes = (digits >> 1) + 1, nibbles = bytes * 2 - 1;
  const n = String(whole(v, scale) % 10 ** digits).padStart(nibbles, '0');
  const sign = !signed ? 0xF : v < 0 ? 0xD : 0xC;
  const all = [...n].map(Number).concat(sign);
  const out = [];
  for (let i = 0; i < bytes; i++) out.push(all[2 * i] * 16 + all[2 * i + 1]);
  return out;
}

export function encodeBinary(v, digits, scale, signed, littleEndian = false) {
  const bytes = binaryBytes(digits);
  let n = BigInt(whole(v, scale) % 10 ** digits);
  if (signed && v < 0) n = (1n << BigInt(bytes * 8)) - n;
  const out = [];
  for (let i = 0; i < bytes; i++) { out.unshift(Number(n & 255n)); n >>= 8n; }
  return littleEndian ? out.reverse() : out;
}

/** An edited picture, filled in: ZZ9.99 and 5.2 give '  5.20'. */
export function encodeEdited(v, pic) {
  const p = expandPic(pic);
  const point = p.indexOf('.');
  const intPart = point < 0 ? p : p.slice(0, point);
  const info = readPic(pic);
  const digitsStr = String(whole(v, info.scale) % 10 ** info.digits).padStart(info.digits, '0');
  const out = [];
  let d = 0, leading = true, firstFloat = true, lastSpace = -1;
  for (let i = 0; i < p.length; i++) {
    const c = p[i], inInt = i < intPart.length;
    if (c === '$' && firstFloat && inInt) { firstFloat = false; out.push(' '); lastSpace = out.length - 1; continue; }
    if (c === '9' || c === 'Z' || c === '$') {
      const digit = digitsStr[d++];
      if (c === '9' || digit !== '0' || !leading || !inInt) {
        if (leading && p.includes('$') && lastSpace >= 0) out[lastSpace] = '$';
        leading = false; out.push(digit);
      } else { out.push(' '); lastSpace = out.length - 1; }
    } else if (c === ',') {
      if (leading) { out.push(' '); lastSpace = out.length - 1; } else out.push(',');
    } else if (c === '.') {
      if (leading && p.includes('$') && lastSpace >= 0) out[lastSpace] = '$';
      leading = false; out.push('.');
    } else if (c === 'B') out.push(' ');
    else out.push(c);
  }
  return ascii(out.join(''));
}

export function encodeText(s, length) {
  return ascii(s.toUpperCase().padEnd(length, ' ').slice(0, length));
}

/** The bytes of an elementary item holding a value. */
export function encode(item, value) {
  const { info, usage } = item;
  if (info.kind === 'alnum') return encodeText(String(value), info.length);
  if (info.kind === 'edited') return encodeEdited(value, info.pic);
  if (PACKED.has(usage)) return encodePacked(value, info.digits, info.scale, info.signed);
  if (BINARY.has(usage)) return encodeBinary(value, info.digits, info.scale, info.signed, /5$/.test(usage));
  return encodeDisplay(value, info.digits, info.scale, info.signed);
}

/** How the game checks a field's bytes, the way a mainframe's decimal instructions do. */
export function dataClass(item) {
  if (item.info.kind !== 'numeric') return 'text';
  if (PACKED.has(item.usage)) return 'packed';
  if (BINARY.has(item.usage)) return 'binary';
  return 'zoned';
}

/** Is this data what the item says it is? A zoned or packed number with other bytes in it
 *  is the data exception, S0C7, that stops a mainframe job. */
export function valid(cls, bytes, signed) {
  if (cls === 'zoned') return bytes.every((b, i) => (b >= 0x30 && b <= 0x39) || (signed && i === bytes.length - 1 && b >= 0x70 && b <= 0x79));
  if (cls === 'packed') return bytes.every((b, i) => {
    const hi = b >> 4, lo = b & 15;
    return hi <= 9 && (i === bytes.length - 1 ? lo >= 10 : lo <= 9);
  });
  return true;
}

export function picText(item) {
  const raw = item.pic.toUpperCase();
  return item.info.kind === 'numeric' && item.usage && item.usage !== 'DISPLAY' ? `PIC ${raw} ${item.usage}` : `PIC ${raw}`;
}

export { BINARY, PACKED };
