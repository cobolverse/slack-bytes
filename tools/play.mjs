// Plays Slack Bytes in Chrome, and fails on any script error, failed request, sideways
// scrolling on a phone, or a step that doesn't do what it should.
//
//   npm install --no-save playwright-core && node tools/play.mjs
//
// SHOTS=dir keeps screenshots there. SHOTS_LOG=1 also prints each one into the log, as a
// line "SHOT name <base64 JPEG>", so a run's pictures can be read back from its log.

import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, extname, normalize, dirname } from 'node:path';

const require = createRequire(import.meta.url);
const root = dirname(dirname(new URL(import.meta.url).pathname));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.cob': 'text/plain; charset=utf-8', '.cpy': 'text/plain; charset=utf-8', '.woff2': 'font/woff2' };
let chromium, options = {};
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('playwright-core')); options = { channel: 'chrome' }; }

const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  let body;
  try { body = await readFile(join(root, normalize(path))); } catch { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ ...options, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const { SHOTS, SHOTS_LOG } = process.env;
if (SHOTS) await mkdir(SHOTS, { recursive: true });

let failed = 0;
const fail = m => { failed++; console.log(`  FAIL ${m}`); };
const ok = (c, m) => { if (!c) fail(m); else console.log(`  ok ${m}`); };
const wait = ms => new Promise(r => setTimeout(r, ms));

async function shot(page, name) {
  const jpg = await page.screenshot({ type: 'jpeg', quality: 62 });
  if (SHOTS) await writeFile(join(SHOTS, `${name}.jpg`), jpg);
  if (SHOTS_LOG) console.log(`SHOT ${name} ${jpg.toString('base64')}`);
}
async function open(viewport, extra = {}) {
  const page = await browser.newPage({ viewport, ...extra });
  const problems = [];
  page.on('pageerror', e => problems.push(`script error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
  await page.goto(url);
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'yes', null, { timeout: 30000 });
  return { page, problems };
}
const state = page => page.evaluate(() => {
  const s = slack.engine.state;
  return { mode: s.mode, level: s.level, score: s.score, written: s.written, total: s.totalWritten, abends: s.abends, lrecl: s.lrecl, piece: s.piece && { name: s.piece.name, col: s.piece.col, width: s.piece.width, ghost: s.piece.ghost, row: s.piece.row }, frames: slack.frames, pads: s.pads };
});

/* ---- desktop */
{
  console.log('desktop 1440x900');
  const { page, problems } = await open({ width: 1440, height: 900 });
  const f0 = await page.evaluate(() => slack.frames);
  await wait(3000);
  const f1 = await page.evaluate(() => slack.frames);
  console.log(`  ${((f1 - f0) / 3).toFixed(1)} frames a second on SwiftShader, the robot playing behind the title, at scale ${await page.evaluate(() => slack.scale)}`);
  ok(f1 - f0 > 3, 'the stage draws frames');
  const demo = await state(page);
  ok(demo.piece || demo.mode !== 'playing', 'the title screen has a game going behind it');
  await shot(page, '01-title');

  // a record that closes exactly: WS-ID turned to COMP-3 is 3 bytes, and 3 are free
  await page.evaluate(() => slack.arrange({ level: 1, rows: [
    [['WS-NAME', 0, 0], ['WS-ID', 0, 8], ['WS-I', 0, 12]],
    [['WS-TOTAL', 0, 0], ['WS-ID', 0, 9]],
  ], piece: { name: 'WS-ID', usage: 0, col: 6, row: 12 } }));
  await page.keyboard.press('ArrowUp');
  let s = await state(page);
  ok(s.piece.width === 3, `ArrowUp turns WS-ID to COMP-3: 3 bytes (it is ${s.piece.width})`);
  for (let i = 0; i < 12 && (await state(page)).piece.col < 13; i++) await page.keyboard.press('ArrowRight');
  s = await state(page);
  ok(s.piece.col === 13 && s.piece.ghost === 1, `it can be moved over the gap (col ${s.piece.col}, lands on record ${s.piece.ghost})`);
  await wait(150);
  await shot(page, '02-aim');
  await page.keyboard.press('Space');
  await wait(160);
  await shot(page, '03-write');
  await wait(900);
  s = await state(page);
  ok(s.written === 1 && s.score > 0, `Space drops it and the record is written (records ${s.written}, score ${s.score})`);

  // usage and walls
  await page.evaluate(() => slack.arrange({ level: 2, piece: { name: 'CUST-BALANCE', usage: 0, col: 0, row: 14 } }));
  await page.keyboard.press('ArrowLeft');
  s = await state(page);
  ok(s.piece.col === 0, 'a field stops at the left of the record');
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => { const p = slack.engine.state.piece; return p.col + p.width === slack.engine.state.lrecl; }, null, { timeout: 15000 }).catch(() => {});
  await page.keyboard.up('ArrowRight');
  s = await state(page);
  ok(s.piece.col + s.piece.width === s.lrecl, `holding → runs it to the right end (col ${s.piece.col} of ${s.lrecl})`);

  // a REDEFINES that puts text over a number, then the WRITE that ABENDs
  await page.evaluate(() => slack.arrange({ level: 4, rows: [
    [['R-DATE', 0, 0], ['P9', 0, 8], ['B5', 0, 13], ['R-LONG', 0, 17], ['P4', 0, 21]],
  ], next: ['N7', 'B1', 'R-END'], piece: { name: 'R-SHORT', col: 2, row: 9 } }));
  s = await state(page);
  ok(s.piece.ghost === 0, `R-SHORT REDEFINES R-DATE sinks into record 0 (it lands on ${s.piece.ghost})`);
  const spoil = await page.evaluate(() => slack.engine.preview().length);
  ok(spoil === 3, `the ghost shows the 3 bytes it would spoil (${spoil})`);
  await wait(200);
  await shot(page, '04-redefines');
  await page.keyboard.press('Space');
  await wait(350);
  const bad = await page.evaluate(() => slack.engine.state.cells[0].filter(c => c?.bad).length);
  ok(bad === 8, `R-DATE now holds bad data in all 8 of its bytes (${bad})`);
  await shot(page, '05-bad-data');
  for (let i = 0; i < 30 && (await state(page)).piece?.col < 24; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await wait(260);
  await shot(page, '06-abend');
  await wait(1200);
  s = await state(page);
  ok(s.abends === 1 && s.written === 0, `filling that record ABENDs it: S0C7 (abends ${s.abends})`);

  // padding with slack
  await page.evaluate(() => slack.arrange({ level: 1, rows: [[['WS-NAME', 0, 0], ['WS-TOTAL', 2, 8]]], piece: { name: 'WS-I', col: 0, row: 14 } }));
  await page.keyboard.press('KeyF');
  await wait(800);
  s = await state(page);
  ok(s.written === 1 && s.pads === 1, `F pads a record that is 3/4 data and writes it (pads ${s.pads})`);

  // the robot plays the wide PAYROLL dataset for a while
  await page.evaluate(() => { slack.arrange({ level: 3 }); slack.autoplay(true); });
  await wait(9000);
  s = await state(page);
  ok(s.mode !== 'over' || s.total > 0, `the robot plays PAYROLL (records ${s.total}, score ${s.score})`);
  await shot(page, '07-payroll');
  await page.evaluate(() => slack.autoplay(false));

  // pause shows the shader's WORKING-STORAGE as dials
  await page.keyboard.press('KeyP');
  await wait(200);
  const dials = await page.locator('#dials input').count();
  ok(dials >= 3, `pausing shows the dials of BOARD.cob (${dials})`);
  await shot(page, '08-paused');
  await page.keyboard.press('KeyP');

  // stack fields up to the top: SB37
  await page.evaluate(() => slack.arrange({ level: 1 }));
  for (let i = 0; i < 40 && (await state(page)).mode === 'playing'; i++) { await page.keyboard.press('Space'); await wait(40); }
  await wait(1500);
  s = await state(page);
  ok(s.mode === 'over', 'dropping fields with no plan fills the dataset: SB37');
  ok(await page.locator('#over').isVisible(), 'the game over card shows');
  await shot(page, '09-over');
  for (const p of problems) fail(p);
  await page.close();
}

/* ---- phone */
{
  console.log('phone 390x844');
  const { page, problems } = await open({ width: 390, height: 844 }, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await wait(1500);
  await shot(page, '10-phone-title');
  await page.tap('#go');
  await wait(400);
  console.log(`  scrolled ${await page.evaluate(() => scrollY)}px after the tap`);
  ok((await state(page)).mode === 'playing', 'a tap starts the game');
  await page.tap('[data-key="usage"]');
  await page.tap('[data-key="right"]');
  await page.tap('[data-key="drop"]');
  await wait(400);
  const s = await state(page);
  ok(s.piece && (await page.evaluate(() => slack.engine.state.drops)) === 1, 'the touch buttons move and drop');
  await shot(page, '11-phone-game');
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(over <= 0, `the page doesn't scroll sideways (${over}px)`);
  for (const p of problems) fail(p);
  await page.close();
}

await browser.close();
server.close();
console.log(failed ? `${failed} problems` : 'all good');
process.exit(failed ? 1 : 0);
