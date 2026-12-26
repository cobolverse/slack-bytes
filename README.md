# Slack Bytes

A falling-field game. Fields from real copybooks drop into a dataset, each one a bar as wide as
the bytes GnuCOBOL gives it. Fill a record exactly and it is written. Leave a gap and it is slack.

Every pixel is drawn by COBOL: [`cobol/BOARD.cob`](cobol/BOARD.cob) is compiled to a shader by
[cobgl](https://github.com/cobolverse/cobgl) as the page loads. The rules are COBOL too:
[`cobol/RULES.cob`](cobol/RULES.cob) decides where a field lands, whether a record holds good data,
and what a WRITE scores, run by cobgl's JavaScript back end.

## Play

| Key | |
|---|---|
| `←` `→` (or `A` `D`) | move the field; hold to run |
| `↑` (or `W`, `X`) | change its USAGE: `DISPLAY`, `COMP-3`, `COMP`. Its width changes with it |
| `↓` (or `S`) | fall faster |
| `Space` | drop |
| `F` | pad the lowest record with spaces and write it now: it has to be 3/4 data, and the slack costs you |
| `P`, `Esc` | hold the job. The pause card has the shader's dials |
| `M` | sound |

On a phone, the buttons under the dataset do the same.

**Fill a record exactly.** A record is one row, `LRECL` bytes wide. When every byte is taken, it is
written and the records above it move down. Records written in a row, one with each field you drop,
make a block and multiply the score.

**Change the USAGE.** `PIC S9(7)V99` is 9 bytes as `DISPLAY`, 5 as `COMP-3` and 4 as `COMP`. Turning
a number is how you make it fit.

**REDEFINES shares storage.** A REDEFINES doesn't stack. It sinks into the record under it and its
bytes go over whatever was there. Put digits over digits and all is well. Put text over a zoned or
packed number and that number now holds bad data: the bytes turn red, and the ghost warns you before
you drop. When that record is full, the WRITE ABENDs with a data exception, S0C7, and the record is
thrown out. Three of those and the operator cancels the job.

**SB37.** When the next field has nowhere to go, the dataset is out of space.

## The copybooks

The levels are copybooks from cobolverse repositories, as they are there:

| Level | Copybook | From | LRECL |
|---|---|---|---|
| 1 | `LEDGER` | cobrewind's demo, `examples/ledger.cbl` | 16 |
| 2 | `CUSTOMER` | cobls's hover demo, `site/customer.cbl` | 24 |
| 3 | `PAYROLL` | Punchcard's payroll step, `examples/payroll.cbl` | 32 |
| 4 | `LAYOUT` | cobls's layout corner cases, `tests/corpus/layout.cbl` | 28 |

Then they come round again, faster. Every elementary item that fits a record is a field you can be
dealt; `OCCURS` items come more often. A `REDEFINES` that fits a record is dealt whole, its subfields
side by side.

The bytes are real. A zoned number is ASCII digits, with the sign in the last one (`-5` is `u`). A
packed number is two digits to a byte and a sign nibble, C, D or F. `COMP` is big-endian, `COMP-5`
the machine's way round. An edited picture is what a `MOVE` to it would print. The screen shows each
byte as a character if it prints and as two hex digits if it doesn't, the way a dump does.

## How do we know it's right?

GnuCOBOL says so. [`tools/check-layout.mjs`](tools/check-layout.mjs) writes a COBOL program for each
copybook that `COPY`s it and has GnuCOBOL report the length and offset of every item, then moves the
game's values into every field, in every usage it can be turned to, and prints the bytes in hex. All
284 have to match what [`js/copybook.js`](js/copybook.js) computes.

[`test/game.test.mjs`](test/game.test.mjs) plays the game without a screen: records that fill, a
REDEFINES that spoils a number, padding, SB37, and whole games played by the robot that plays behind
the title. It also holds the COBOL rules to the page's own check on 3,000 random fields.
[`tools/play.mjs`](tools/play.mjs) plays it in Chrome, at desktop and phone size, and fails on any
error.

```sh
npm test                      # the game, in Node
node tools/check-layout.mjs   # needs cobc (GnuCOBOL 3.1 or 3.2)
npm install --no-save playwright-core && SHOTS=shots node tools/play.mjs
```

## Run it

There is no build step. Serve this directory and open it:

```sh
python3 -m http.server 8000   # then http://localhost:8000/
```

It needs WebGL 2. `vendor/cobgl/` is cobgl's `src/` at
[7e49577](https://github.com/cobolverse/cobgl/commit/7e49577), the commit that brought exact `V` decimals.

## Files

| | |
|---|---|
| `cobol/BOARD.cob` | the pixel program: records, fields, bytes, the ghost, the CRT |
| `cobol/SPARKS.cob`, `cobol/SPARK-DOT.cob` | a vertex and a pixel program for the bytes that fly |
| `cobol/RULES.cob` | landing, data exceptions and scoring |
| `copybooks/` | the four levels |
| `js/copybook.js` | reading copybooks, laying them out, values to bytes |
| `js/engine.js` | the game, without a screen |
| `js/main.js` | input, sound, panels and the stage |
| `js/bot.js` | the robot |

The fonts are IBM Plex Mono, IBM Plex Sans Condensed and Unbounded, under the SIL Open Font License (`fonts/`).
