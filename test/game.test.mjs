// The game without a screen: the copybooks, the COBOL rules, and whole games played by
// the robot. node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile } from '../vendor/cobgl/cobgl.js';
import { createEngine, DEPTH } from '../js/engine.js';
import { LEVELS, catalog, rng } from '../js/pieces.js';
import { valid, encodePacked, encodeDisplay, encodeEdited } from '../js/copybook.js';
import { plan, step, shouldPad } from '../js/bot.js';

const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const rulesCode = compile(read('cobol/RULES.cob'), { target: 'js', file: 'RULES.cob' }).code;
const rules = () => new Function(rulesCode)();
const levels = LEVELS.map(l => ({ ...l, text: read(`copybooks/${l.file}`) }));

test('the shaders compile', () => {
  const board = compile(read('cobol/BOARD.cob'), { file: 'BOARD.cob', memory: true, dials: true });
  assert.deepEqual(board.dials.map(d => d.name), ['GLOW', 'SCANLINES', 'PHOSPHOR']);
  const v = compile(read('cobol/SPARKS.cob'), { file: 'SPARKS.cob', memory: true });
  compile(read('cobol/SPARK-DOT.cob'), { file: 'SPARK-DOT.cob', memory: true, from: v });
});

test('every level has fields that fit, and REDEFINES from level 2', () => {
  for (const [i, l] of levels.entries()) {
    const c = catalog(l.text, l.lrecl);
    assert.ok(c.fields.length >= 5, l.file);
    if (i > 0) assert.ok(c.redefines.length >= 1, `${l.file} has a REDEFINES piece`);
  }
});

test('the bytes a few known values take', () => {
  assert.deepEqual(encodePacked(-12345.67, 7, 2, true), [0x12, 0x34, 0x56, 0x7d]);
  assert.deepEqual(encodeDisplay(-5, 3, 0, true), [0x30, 0x30, 0x75]);
  assert.equal(String.fromCharCode(...encodeEdited(1234.5, '$$$,$$$,$$9.99')), '     $1,234.50');
  assert.equal(String.fromCharCode(...encodeEdited(0, 'ZZ9.99')), '  0.00');
});

test('the COBOL rules and the page agree on what is bad data', () => {
  const r = rules(), random = rng(9);
  for (let n = 0; n < 3000; n++) {
    const cls = random() < 0.5 ? 'zoned' : 'packed', len = 1 + Math.floor(random() * 6), signed = random() < 0.5;
    const pick = () => { const k = random(); return k < 0.45 ? 0x30 + Math.floor(random() * 10) : k < 0.6 ? 0x70 + Math.floor(random() * 10) : k < 0.8 ? Math.floor(random() * 10) * 16 + Math.floor(random() * 16) : Math.floor(random() * 256); };
    const bytes = Array.from({ length: len }, pick);
    const L = r.L;
    L.OP = 2; L.LRECL = len; L.FIELD_COUNT = 1; L.REDEFINES_COUNT = 0; L.STREAK = 1; L.LEVEL_NO = 1; L.SLACK_BYTES = 0;
    L.FIELD_START[0] = 1; L.FIELD_LENGTH[0] = len; L.FIELD_CLASS[0] = cls === 'zoned' ? 2 : 3; L.FIELD_SIGNED[0] = signed ? 1 : 0;
    bytes.forEach((b, i) => { L.RECORD_BYTE[i] = b; });
    r.RUN();
    assert.equal(L.BAD_FIELD === 0, valid(cls, bytes, signed), `${cls} ${signed} ${bytes}`);
  }
});

test('a record that fills exactly is written and scores', () => {
  const e = createEngine({ levels, rules: rules(), seed: 3 });
  e.arrange({ level: 1, rows: [[['WS-TOTAL', 0, 0], ['WS-ID', 0, 9]]], piece: { name: 'WS-ID', usage: 0, col: 0, row: 12 } });
  assert.ok(e.turn());
  assert.equal(e.state.piece.width, 3);
  while (e.state.piece.col < 13) assert.ok(e.move(1));
  assert.equal(e.move(1), false, 'the right end stops it');
  e.hardDrop();
  for (let i = 0; i < 60; i++) e.tick(16);
  assert.equal(e.state.written, 1);
  assert.equal(e.state.score, (16 * 10 + 3 * 25) * 1);
  assert.ok(e.state.cells[0].every(c => !c), 'the record is gone');
});

test('text REDEFINES over a number spoils it, and the WRITE ABENDs', () => {
  const e = createEngine({ levels, rules: rules(), seed: 3 });
  e.arrange({ level: 4, rows: [[['R-DATE', 0, 0], ['P9', 0, 8], ['B5', 0, 13], ['R-LONG', 0, 17], ['P4', 0, 21]]], next: ['N7', 'B1', 'B1'], piece: { name: 'R-SHORT', col: 2, row: 9 } });
  assert.equal(e.state.piece.ghost, 0);
  assert.equal(e.preview().length, 3);
  e.hardDrop();
  assert.equal(e.state.cells[0].filter(c => c?.bad).length, 8);
  while (e.state.piece.col < 24) e.move(1);
  e.hardDrop();
  for (let i = 0; i < 100; i++) e.tick(16);
  assert.equal(e.state.abends, 1);
  assert.equal(e.state.written, 0);
});

test('a numeric REDEFINES over the same digits is fine', () => {
  const e = createEngine({ levels, rules: rules(), seed: 4 });
  e.arrange({ level: 2, rows: [[['CUST-SINCE', 0, 0]]], piece: { name: 'CUST-SINCE-PARTS', col: 0, row: 9 } });
  assert.equal(e.preview().length, 0);
  e.hardDrop();
  assert.equal(e.state.cells[0].filter(c => c?.bad).length, 0);
  assert.equal(e.state.cells[0].filter(c => c?.shared).length, 8);
});

test('padding needs three quarters of a record', () => {
  const e = createEngine({ levels, rules: rules(), seed: 5 });
  e.arrange({ level: 1, rows: [[['WS-NAME', 0, 0]]] });
  assert.equal(e.pad(), false);
  e.arrange({ level: 1, rows: [[['WS-NAME', 0, 0], ['WS-TOTAL', 2, 8]]] });
  assert.equal(e.pad(), true);
  for (let i = 0; i < 60; i++) e.tick(16);
  assert.equal(e.state.written, 1);
  assert.equal(e.state.score, (12 * 10 + 2 * 25 - 4 * 15) * 1);
});

test('the robot plays whole games through more than one dataset', () => {
  let best = 0;
  for (const seed of [1, 2, 3]) {
    const e = createEngine({ levels, rules: rules(), seed });
    e.start(1);
    let key = null, target = null;
    for (let t = 0; t < 400000 && e.state.mode !== 'over'; t++) {
      const s = e.state;
      if (s.mode === 'closing') { e.tickClosing(16); continue; }
      if (s.piece && !s.ejecting) {
        if (shouldPad(e)) e.pad();
        if (s.piece && key !== s.piece.line + s.piece.seed) { key = s.piece.line + s.piece.seed; target = plan(e); }
        if (s.piece && t % 3 === 0) step(e, target);
      }
      e.tick(16);
      e.events.length = 0;
    }
    assert.equal(e.state.mode, 'over');
    best = Math.max(best, e.state.level);
    assert.ok(e.state.totalWritten >= 6, `seed ${seed}: ${e.state.totalWritten} records`);
  }
  assert.ok(best >= 3, `the robot reached level ${best}`);
});

test('SB37 when the dataset is full', () => {
  const e = createEngine({ levels, rules: rules(), seed: 6 });
  e.start(1);
  for (let i = 0; i < 40 && e.state.mode === 'playing'; i++) { e.hardDrop(); for (let k = 0; k < 40; k++) e.tick(16); }
  assert.equal(e.state.mode, 'over');
  assert.equal(e.state.code, 'SB37');
  assert.ok(e.state.cells[DEPTH - 1].some(Boolean) || e.state.piece.ghost >= DEPTH - 1);
});
