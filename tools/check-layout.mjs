// Holds the game's copybook layouts and bytes to GnuCOBOL.
//
//   node tools/check-layout.mjs            needs cobc (GnuCOBOL 3.2) on the PATH
//
// For each copybook in copybooks/ it writes a COBOL program that COPYs it, then has
// GnuCOBOL say how long every item is, where it starts in its 01, and, after a MOVE,
// what bytes are in it, in hex. The same values go through js/copybook.js, and every
// number has to match. The other usages a piece can turn to are checked the same way,
// as items of their own.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { walk } from '../js/copybook.js';
import { LEVELS, catalog, makePiece, rng } from '../js/pieces.js';

const root = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const hex = b => b.map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
const card = s => '       ' + s;

function literal(part) {
  if (part.item.info.kind === 'alnum') return `"${String(part.value).toUpperCase()}"`;
  const s = part.item.info.scale;
  return s ? Number(part.value).toFixed(s) : String(Math.trunc(part.value));
}

let failures = 0, checks = 0;
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'slack-'));

for (const level of LEVELS) {
  const text = fs.readFileSync(path.join(root, 'copybooks', level.file), 'utf8');
  const { roots, fields, redefines } = catalog(text, level.lrecl);
  const random = rng(2026);
  const want = new Map();          // key -> expected text
  const procedure = [], extra = [];
  const sub = (it, p) => { const n = [...p, it].filter(x => x.occurs > 1).length; return n ? `(${Array(n).fill(1).join(', ')})` : ''; };

  // lengths and offsets of every named item
  walk(roots, (it, p) => {
    if (it.name === 'FILLER') return;
    const ref = it.name + sub(it, p);
    const top = p[0] ?? it;
    procedure.push(`DISPLAY "L ${it.name} "`, `    FUNCTION LENGTH(${ref})`);
    want.set(`L ${it.name}`, String(it.size));
    procedure.push(`SET PTR TO ADDRESS OF ${top.name}`, `MOVE PTR-N TO BASE-N`, `SET PTR TO ADDRESS OF`, `    ${ref}`, `COMPUTE OFF-N = PTR-N - BASE-N`, `DISPLAY "O ${it.name} " OFF-N`);
    want.set(`O ${it.name}`, String(it.offset - top.offset));
  });

  // bytes: every usage of every field, and the parts of every REDEFINES piece
  let n = 0;
  const pieces = [];
  for (const f of fields) for (let u = 0; u < (f.usages.length); u++) pieces.push(makePiece(f, random, u));
  for (const r of redefines) pieces.push(makePiece(r, random));
  for (const piece of pieces) for (const part of piece.parts) {
    const name = `ALT-${++n}`;
    const it = part.item;
    const usage = it.info.kind === 'numeric' && part.usage !== 'DISPLAY' ? ` ${part.usage}` : '';
    extra.push(`01 ${name} PIC ${it.pic}${usage}.`, `01 ${name}-X REDEFINES ${name} PIC X(${part.bytes.length}).`);
    procedure.push(`MOVE ${literal(part)} TO ${name}`, `MOVE ${name}-X TO HEX-IN`, `MOVE ${part.bytes.length} TO HEX-LEN`, `PERFORM HEXIFY`, `DISPLAY "H ${name} "`, `    HEX-OUT(1:HEX-LEN * 2)`);
    want.set(`H ${name}`, hex(part.bytes));
  }

  const program = [
    'IDENTIFICATION DIVISION.', 'PROGRAM-ID. CHECKLAY.', 'DATA DIVISION.', 'WORKING-STORAGE SECTION.',
    `COPY ${level.file.replace('.cpy', '')}.`,
    '01 PTRS.', '   05 PTR USAGE POINTER.', '   05 PTR-N REDEFINES PTR PIC 9(18) COMP-5.',
    '01 BASE-N PIC 9(18) COMP-5.', '01 OFF-N PIC 9(9).',
    '01 HEX-IN PIC X(64).', '01 HEX-OUT PIC X(128).', '01 HEX-LEN PIC 9(4) COMP-5.',
    '01 HEX-I PIC 9(4) COMP-5.', '01 HEX-B PIC 9(4) COMP-5.', '01 HEX-Q PIC 9(4) COMP-5.', '01 HEX-R PIC 9(4) COMP-5.', '01 HEX-AT PIC 9(4) COMP-5.', '01 HEX-DIGITS PIC X(16) VALUE "0123456789ABCDEF".',
    ...extra,
    'PROCEDURE DIVISION.', 'MAIN-LINE.', ...procedure.map(s => '    ' + s), '    STOP RUN.',
    'HEXIFY.', '    PERFORM VARYING HEX-I FROM 1 BY 1 UNTIL HEX-I > HEX-LEN',
    '        COMPUTE HEX-B = FUNCTION ORD(HEX-IN(HEX-I:1)) - 1',
    '        COMPUTE HEX-Q = HEX-B / 16 + 1',
    '        COMPUTE HEX-R = FUNCTION MOD(HEX-B, 16) + 1',
    '        COMPUTE HEX-AT = HEX-I * 2 - 1',
    '        MOVE HEX-DIGITS(HEX-Q:1) TO HEX-OUT(HEX-AT:1)',
    '        MOVE HEX-DIGITS(HEX-R:1) TO HEX-OUT(HEX-AT + 1:1)',
    '    END-PERFORM.',
  ].map(card).join('\n') + '\n';
  const src = path.join(work, 'CHECKLAY.cob'), exe = path.join(work, 'checklay');
  fs.writeFileSync(src, program);
  execFileSync('cobc', ['-x', '-I', path.join(root, 'copybooks'), '-o', exe, src], { stdio: 'inherit' });
  const out = execFileSync(exe, { encoding: 'utf8' }).split('\n').filter(Boolean);
  const got = new Map(out.map(l => { const [k, name, ...v] = l.trim().split(/\s+/); return [`${k} ${name}`, v.join(' ')]; }));
  for (const [k, v] of want) {
    checks++;
    let g = got.get(k);
    if (g !== undefined && (k.startsWith('L') || k.startsWith('O'))) g = String(Number(g));
    if (g !== v) { failures++; console.log(`${level.file}: ${k}: GnuCOBOL says ${g}, the game says ${v}`); }
  }
  console.log(`${level.file}: ${want.size} checks`);
}
console.log(failures ? `${failures} of ${checks} differ from GnuCOBOL` : `all ${checks} match GnuCOBOL`);
process.exit(failures ? 1 : 0);
