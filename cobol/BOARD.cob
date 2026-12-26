       IDENTIFICATION DIVISION.
       PROGRAM-ID. BOARD.
      *----------------------------------------------------------------
      * Every pixel of the dataset: the records being filled, the field
      * that is falling, where it will land, and the bytes in all of
      * them, drawn as a dump would show them. cobgl compiles this to
      * a shader, so it runs once for each pixel, every frame.
      *
      * The page measures everything in bytes and records: column 0
      * is the first byte of a record, row 0 the bottom of the
      * dataset. Only this program knows how big a byte is on screen.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
      * Turn these and the picture changes while you play.
       01 GLOW                 COMP-1 VALUE 0.55.
          88 GLOW-RANGE        VALUE 0 THRU 1.5.
       01 SCANLINES            COMP-1 VALUE 0.16.
          88 SCANLINES-RANGE   VALUE 0 THRU 0.6.
       01 PHOSPHOR             COMP-1 VALUE 1.
          88 PHOSPHOR-RANGE    VALUE 0.3 THRU 1.6.
       LOCAL-STORAGE SECTION.
       01 X                    COMP-1.
       01 Y                    COMP-1.
       01 BYTE-W               COMP-1.
       01 BYTE-H               COMP-1.
       01 LEFT-AT              COMP-1.
       01 BOTTOM-AT            COMP-1.
       01 U                    COMP-1.
       01 V                    COMP-1.
       01 FU                   COMP-1.
       01 FV                   COMP-1.
       01 COL-NO               PIC S9(4) COMP-5.
       01 ROW-NO               PIC S9(4) COMP-5.
       01 K                    PIC S9(4) COMP-5.
       01 HIGH-NIBBLE          PIC S9(4) COMP-5.
       01 LOW-NIBBLE           PIC S9(4) COMP-5.
       01 FLAGS                PIC S9(4) COMP-5.
       01 THE-BYTE             COMP-1.
       01 THE-CLASS            COMP-1.
       01 THE-SEED             COMP-1.
       01 LIGHT                COMP-1.
       01 EDGE                 COMP-1.
       01 HATCH                COMP-1.
       01 BAD                  COMP-1.
       01 LEFT-END             COMP-1.
       01 RIGHT-END            COMP-1.
       01 LAID                 COMP-1.
       01 INK-R                COMP-1.
       01 INK-G                COMP-1.
       01 INK-B                COMP-1.
       01 BASE-R               COMP-1.
       01 BASE-G               COMP-1.
       01 BASE-B               COMP-1.
       01 GLYPH-W              COMP-1.
       01 D                    COMP-1.
       01 SHADE                COMP-1.
       01 FREE-BYTES           PIC S9(4) COMP-5.
       01 ONE-CHAR             PIC X.
       01 TWO-CHARS            PIC X(2).
       01 SPOT.
          05 SPOT-X            COMP-1.
          05 SPOT-Y            COMP-1.
       01 INK                  COMP-1.
       LINKAGE SECTION.
       01 FRAME.
          05 SCREEN-W          COMP-1.
          05 SCREEN-H          COMP-1.
          05 CLOCK             COMP-1.
          05 LRECL              COMP-1.
          05 DEPTH              COMP-1.
          05 SHAKE-X           COMP-1.
          05 SHAKE-Y           COMP-1.
          05 DANGER            COMP-1.
          05 ENDED             COMP-1.
          05 OPENING           COMP-1.
          05 DROP-AT           COMP-1.
          05 DROP-BY           COMP-1.
          05 LEVEL-HUE         COMP-1.
      *   how much taller a byte is than it is wide
          05 BYTE-SHAPE        COMP-1.
       01 FALLING.
          05 PIECE-COL         COMP-1.
          05 PIECE-ROW         COMP-1.
          05 PIECE-WIDTH       COMP-1.
          05 PIECE-REDEFINES   COMP-1.
          05 GHOST-ROW         COMP-1.
          05 PIECE-FLASH       COMP-1.
      * The page's printable characters, X"20" to X"7E", in order.
       01 LETTERS              PIC X(95).
      * The COBOL line the falling piece came from.
       01 PIECE-LABEL          PIC X(48).
      * Each byte of the dataset: its value (-1 if nobody has it),
      * what kind of field holds it, flags, and a number for that field.
      * Flags: 1 first byte of a field, 2 last byte, 4 a REDEFINES
      * shares it, 8 it is bad data.
       01 DATASET.
          05 DATASET-ROW       OCCURS 24 TIMES.
             10 CELL           OCCURS 32 TIMES.
                15 CELL-BYTE   COMP-1.
                15 CELL-CLASS  COMP-1.
                15 CELL-FLAGS  COMP-1.
                15 CELL-SEED   COMP-1.
      * The falling piece, byte by byte, the same way.
       01 PIECE.
          05 PIECE-ROW-1       OCCURS 1 TIMES.
             10 PIECE-CELL     OCCURS 32 TIMES.
                15 PIECE-BYTE  COMP-1.
                15 PIECE-CLASS COMP-1.
                15 PIECE-FLAGS COMP-1.
                15 PIECE-SEED  COMP-1.
      * Each record: a flash when it is written, red when it ABENDs,
      * and how many of its bytes are still free.
       01 RECORD-TABLE.
          05 RECORD-ROW        OCCURS 1 TIMES.
             10 RECORD-INFO    OCCURS 24 TIMES.
                15 RECORD-FLASH COMP-1.
                15 RECORD-BAD  COMP-1.
                15 RECORD-FREE COMP-1.
                15 RECORD-USED COMP-1.
       01 PIXEL.
          05 PIXEL-X           COMP-1.
          05 PIXEL-Y           COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
       PROCEDURE DIVISION USING FRAME FALLING LETTERS PIECE-LABEL
                                DATASET PIECE RECORD-TABLE PIXEL
                                COLOR-OUT.
       MAIN-LINE.
           PERFORM MEASURE
           PERFORM PAINT-THE-ROOM
           IF U >= 0 AND U < LRECL AND V >= 0 AND V < DEPTH
               PERFORM PAINT-THE-DATASET
           ELSE
               PERFORM PAINT-THE-MARGINS
           END-IF
           IF ENDED = 0 AND PIECE-WIDTH > 0
               PERFORM PAINT-THE-LABEL
           END-IF
           PERFORM FINISH
           GOBACK.

       MEASURE.
      * Two bytes of margin at the right, one at the top, then the
      * biggest bytes that fit.
           COMPUTE X = PIXEL-X - SHAKE-X
           COMPUTE Y = PIXEL-Y - SHAKE-Y
           COMPUTE BYTE-W = FUNCTION MIN(SCREEN-W / (LRECL + 3.6),
                            SCREEN-H / ((DEPTH + 1.9) * BYTE-SHAPE))
           COMPUTE BYTE-H = BYTE-W * BYTE-SHAPE
           COMPUTE LEFT-AT = (SCREEN-W - (LRECL + 3.6) * BYTE-W) / 2
                           + 0.6 * BYTE-W
           COMPUTE BOTTOM-AT = (SCREEN-H - (DEPTH + 1.9) * BYTE-H) / 2
                             + 0.3 * BYTE-H
           COMPUTE U = (X - LEFT-AT) / BYTE-W
           COMPUTE V = (Y - BOTTOM-AT) / BYTE-H.

       PAINT-THE-ROOM.
      * Behind the dataset: a dark console, with the holes of a card.
           COMPUTE SHADE = 0.35 + 0.65 * PIXEL-Y / SCREEN-H
           COMPUTE OUT-R = 0.018 * SHADE
           COMPUTE OUT-G = 0.024 * SHADE
           COMPUTE OUT-B = 0.045 * SHADE
           COMPUTE FU = FUNCTION MOD(X, 18) - 9
           COMPUTE FV = FUNCTION MOD(Y, 30) - 15
           IF FUNCTION ABS(FU) < 2.5 AND FUNCTION ABS(FV) < 5
               ADD 0.012 TO OUT-R OUT-G
               ADD 0.02 TO OUT-B
           END-IF.

       PAINT-THE-DATASET.
           COMPUTE COL-NO = FUNCTION INTEGER(U) + 1
      *    A written record leaves a gap that the records above fall
      *    into: draw them where they were a moment ago.
           IF V >= DROP-AT + DROP-BY
               COMPUTE V = V - DROP-BY
           END-IF
           COMPUTE ROW-NO = FUNCTION INTEGER(V) + 1
           COMPUTE FU = U - COL-NO + 1
           COMPUTE FV = V - ROW-NO + 1
      *    The well itself: a faint grid, a line every four bytes.
           COMPUTE OUT-R = 0.03
           COMPUTE OUT-G = 0.045
           COMPUTE OUT-B = 0.07
           IF FU < 0.04 OR FV < 0.03
               ADD 0.025 TO OUT-R OUT-G OUT-B
           END-IF
           IF FU < 0.06 AND FUNCTION MOD(COL-NO - 1, 4) = 0
               ADD 0.03 TO OUT-G OUT-B
           END-IF
           IF ROW-NO > DEPTH - 3
               COMPUTE OUT-R = OUT-R + DANGER * 0.12
                       * (0.6 + 0.4 * FUNCTION SIN(CLOCK * 9))
           END-IF
           MOVE RECORD-FLASH(1, ROW-NO) TO LIGHT
           MOVE CELL-BYTE(ROW-NO, COL-NO) TO THE-BYTE
           IF THE-BYTE >= 0
               MOVE CELL-CLASS(ROW-NO, COL-NO) TO THE-CLASS
               MOVE CELL-FLAGS(ROW-NO, COL-NO) TO FLAGS
               MOVE CELL-SEED(ROW-NO, COL-NO) TO THE-SEED
               MOVE 1 TO LAID
               PERFORM PAINT-A-BYTE
           END-IF
           IF RECORD-BAD(1, ROW-NO) > 0
               COMPUTE D = RECORD-BAD(1, ROW-NO)
               COMPUTE OUT-R = OUT-R + D * 0.5
               COMPUTE OUT-G = OUT-G * (1 - D * 0.6)
               COMPUTE OUT-B = OUT-B * (1 - D * 0.6)
           END-IF
           IF LIGHT > 0
               COMPUTE D = LIGHT * LIGHT
                   * (0.6 + 0.4 * FUNCTION SIN(U * 1.7 - CLOCK * 30))
               ADD D TO OUT-R OUT-G OUT-B
           END-IF
           PERFORM PAINT-THE-GHOST
           PERFORM PAINT-THE-PIECE.

       PAINT-THE-GHOST.
      * Where the piece will land: an outline, and for a REDEFINES,
      * stripes over the storage it would share.
           COMPUTE D = (Y - BOTTOM-AT) / BYTE-H - GHOST-ROW
           IF ENDED = 0 AND D >= 0 AND D < 1
              AND U >= PIECE-COL AND U < PIECE-COL + PIECE-WIDTH
               COMPUTE EDGE = FUNCTION MIN(FUNCTION MIN(D, 1 - D)
                              * BYTE-H, FUNCTION MIN(U - PIECE-COL,
                              PIECE-COL + PIECE-WIDTH - U) * BYTE-W)
               IF EDGE < 2.2
                   COMPUTE OUT-R = OUT-R * 0.4 + 0.45
                   COMPUTE OUT-G = OUT-G * 0.4 + 0.55
                   COMPUTE OUT-B = OUT-B * 0.4 + 0.65
               ELSE
                   IF PIECE-REDEFINES = 1
                       COMPUTE HATCH = FUNCTION MOD(X + Y, 9)
                       IF HATCH < 2.2
                           ADD 0.16 TO OUT-R OUT-G
                           ADD 0.22 TO OUT-B
                       END-IF
                   ELSE
                       ADD 0.05 TO OUT-R OUT-G
                       ADD 0.07 TO OUT-B
                   END-IF
               END-IF
           END-IF.

       PAINT-THE-PIECE.
           COMPUTE D = (Y - BOTTOM-AT) / BYTE-H - PIECE-ROW
           IF ENDED = 0 AND D >= 0 AND D < 1
              AND U >= PIECE-COL AND U < PIECE-COL + PIECE-WIDTH
               COMPUTE K = FUNCTION INTEGER(U - PIECE-COL) + 1
               COMPUTE FU = U - PIECE-COL - K + 1
               MOVE D TO FV
               MOVE PIECE-BYTE(1, K) TO THE-BYTE
               MOVE PIECE-CLASS(1, K) TO THE-CLASS
               MOVE PIECE-FLAGS(1, K) TO FLAGS
               MOVE PIECE-SEED(1, K) TO THE-SEED
               MOVE PIECE-FLASH TO LIGHT
               MOVE 0 TO LAID
               PERFORM PAINT-A-BYTE
           END-IF.

       PAINT-A-BYTE.
      * One byte of a field: the field's colour, its ends, and the byte
      * itself, a character if it prints and two hex digits if not.
           MOVE 0 TO LEFT-END RIGHT-END HATCH BAD
           IF FUNCTION MOD(FLAGS, 2) = 1
               MOVE 1 TO LEFT-END
           END-IF
           IF FUNCTION MOD(FUNCTION INTEGER(FLAGS / 2), 2) = 1
               MOVE 1 TO RIGHT-END
           END-IF
           IF FUNCTION MOD(FUNCTION INTEGER(FLAGS / 4), 2) = 1
               MOVE 1 TO HATCH
           END-IF
           IF FUNCTION MOD(FUNCTION INTEGER(FLAGS / 8), 2) = 1
               MOVE 1 TO BAD
           END-IF
           EVALUATE THE-CLASS
      *        text: amber
               WHEN 1
                   MOVE 1.0 TO INK-R
                   MOVE 0.72 TO INK-G
                   MOVE 0.28 TO INK-B
      *        zoned decimal: cyan
               WHEN 2
                   MOVE 0.3 TO INK-R
                   MOVE 0.86 TO INK-G
                   MOVE 1.0 TO INK-B
      *        packed decimal: green
               WHEN 3
                   MOVE 0.42 TO INK-R
                   MOVE 1.0 TO INK-G
                   MOVE 0.5 TO INK-B
      *        binary: violet
               WHEN OTHER
                   MOVE 0.78 TO INK-R
                   MOVE 0.5 TO INK-G
                   MOVE 1.0 TO INK-B
           END-EVALUATE
           COMPUTE SHADE = 0.85 + 0.3 * THE-SEED
           COMPUTE BASE-R = INK-R * 0.3 * SHADE * PHOSPHOR
           COMPUTE BASE-G = INK-G * 0.3 * SHADE * PHOSPHOR
           COMPUTE BASE-B = INK-B * 0.3 * SHADE * PHOSPHOR
      *    The bar: a bevel on top, a shadow below, a seam between
      *    bytes, and a gap at each end of the field.
           COMPUTE D = FV * BYTE-H
           IF D > BYTE-H - 3
               COMPUTE BASE-R = BASE-R * 1.9 + 0.04
               COMPUTE BASE-G = BASE-G * 1.9 + 0.04
               COMPUTE BASE-B = BASE-B * 1.9 + 0.04
           END-IF
           IF D < 3
               COMPUTE BASE-R = BASE-R * 0.45
               COMPUTE BASE-G = BASE-G * 0.45
               COMPUTE BASE-B = BASE-B * 0.45
           END-IF
           IF LEFT-END = 0 AND FU * BYTE-W < 1
               COMPUTE BASE-R = BASE-R * 0.7
               COMPUTE BASE-G = BASE-G * 0.7
               COMPUTE BASE-B = BASE-B * 0.7
           END-IF
           IF LEFT-END = 1 AND FU * BYTE-W < 3
               COMPUTE BASE-R = BASE-R * 1.6 + 0.05
               COMPUTE BASE-G = BASE-G * 1.6 + 0.05
               COMPUTE BASE-B = BASE-B * 1.6 + 0.05
           END-IF
           IF (LEFT-END = 1 AND FU * BYTE-W < 1.2)
              OR (RIGHT-END = 1 AND (1 - FU) * BYTE-W < 1.5)
              OR D < 1
               MOVE 0.01 TO BASE-R BASE-G
               MOVE 0.02 TO BASE-B
           END-IF
           IF HATCH = 1 AND FUNCTION MOD(X - Y, 7) < 1.6
               COMPUTE BASE-R = BASE-R + 0.1
               COMPUTE BASE-G = BASE-G + 0.1
               COMPUTE BASE-B = BASE-B + 0.12
           END-IF
           IF BAD = 1
               COMPUTE D = 0.5 + 0.5 * FUNCTION SIN(CLOCK * 14
                         + FUNCTION INTEGER(Y / 3))
               COMPUTE BASE-R = 0.35 + 0.35 * D
               COMPUTE BASE-G = 0.02
               COMPUTE BASE-B = 0.05
               MOVE 1 TO INK-R
               MOVE 0.85 TO INK-G
               MOVE 0.8 TO INK-B
           END-IF
           MOVE BASE-R TO OUT-R
           MOVE BASE-G TO OUT-G
           MOVE BASE-B TO OUT-B
           PERFORM FIND-THE-INK
           COMPUTE D = 0.7 + GLOW * 0.5
           COMPUTE OUT-R = OUT-R * (1 - INK * 0.6)
                         + INK * (INK-R * D + 0.12)
           COMPUTE OUT-G = OUT-G * (1 - INK * 0.6)
                         + INK * (INK-G * D + 0.12)
           COMPUTE OUT-B = OUT-B * (1 - INK * 0.6)
                         + INK * (INK-B * D + 0.12)
           IF LIGHT > 0
               COMPUTE OUT-R = OUT-R + LIGHT * 0.5
               COMPUTE OUT-G = OUT-G + LIGHT * 0.5
               COMPUTE OUT-B = OUT-B + LIGHT * 0.5
           END-IF.

       FIND-THE-INK.
           MOVE 0 TO INK
           COMPUTE K = FUNCTION INTEGER(THE-BYTE + 0.5)
           IF K > 32 AND K < 127
               COMPUTE GLYPH-W = FUNCTION MIN(BYTE-W * 0.62,
                                 BYTE-H * 0.5)
               COMPUTE SPOT-X = (FU * BYTE-W - (BYTE-W - GLYPH-W) / 2)
                              / GLYPH-W
               COMPUTE SPOT-Y = (FV * BYTE-H - (BYTE-H - GLYPH-W) / 2)
                              / GLYPH-W
               IF SPOT-X >= 0 AND SPOT-X < 1
                   MOVE LETTERS(K - 31:1) TO ONE-CHAR
                   CALL "DRAW-TEXT" USING ONE-CHAR SPOT INK
               END-IF
           ELSE
               IF K = 32
      *            a space: a dot, low down, as a dump shows it
                   COMPUTE D = FUNCTION MAX(FUNCTION ABS(FU - 0.5)
                             * BYTE-W, FUNCTION ABS(FV - 0.3) * BYTE-H)
                   IF D < BYTE-W * 0.07 + 0.6
                       MOVE 0.45 TO INK
                   END-IF
               ELSE
                   COMPUTE HIGH-NIBBLE = FUNCTION INTEGER(K / 16)
                   COMPUTE LOW-NIBBLE = FUNCTION MOD(K, 16)
                   MOVE LETTERS(HIGH-NIBBLE + 17
                                + 7 * FUNCTION INTEGER(HIGH-NIBBLE / 10)
                                : 1) TO TWO-CHARS(1:1)
                   MOVE LETTERS(LOW-NIBBLE + 17
                                + 7 * FUNCTION INTEGER(LOW-NIBBLE / 10)
                                : 1) TO TWO-CHARS(2:1)
                   COMPUTE GLYPH-W = FUNCTION MIN(BYTE-W * 0.46,
                                     BYTE-H * 0.42)
                   COMPUTE SPOT-X = (FU * BYTE-W
                               - (BYTE-W - 2 * GLYPH-W) / 2) / GLYPH-W
                   COMPUTE SPOT-Y = (FV * BYTE-H
                                  - (BYTE-H - GLYPH-W) / 2) / GLYPH-W
                   IF SPOT-X >= 0 AND SPOT-X < 2
                       CALL "DRAW-TEXT" USING TWO-CHARS SPOT INK
                       COMPUTE INK = INK * 0.8
                   END-IF
               END-IF
           END-IF.

       PAINT-THE-MARGINS.
      * Above the dataset, a ruler of byte positions. Right of each
      * record, how many bytes it still needs.
           COMPUTE ROW-NO = FUNCTION INTEGER(V) + 1
           COMPUTE COL-NO = FUNCTION INTEGER(U) + 1
           IF V >= DEPTH AND V < DEPTH + 0.9 AND U >= 0 AND U < LRECL
               COMPUTE K = FUNCTION INTEGER(U / 4) * 4 + 1
               COMPUTE FU = U - K + 1
               COMPUTE FV = (V - DEPTH) / 0.9
               IF FU < 2
                   PERFORM PRINT-A-NUMBER
                   COMPUTE OUT-R = OUT-R + INK * 0.25
                   COMPUTE OUT-G = OUT-G + INK * 0.45
                   COMPUTE OUT-B = OUT-B + INK * 0.6
               END-IF
               IF U - COL-NO + 1 < 0.08 AND FV < 0.3
                   ADD 0.15 TO OUT-G OUT-B
               END-IF
           END-IF
           IF U >= LRECL + 0.3 AND U < LRECL + 2.6
              AND V >= 0 AND V < DEPTH
               COMPUTE FV = V - ROW-NO + 1
               IF V >= DROP-AT + DROP-BY
                   COMPUTE ROW-NO = FUNCTION INTEGER(V - DROP-BY) + 1
                   COMPUTE FV = V - DROP-BY - ROW-NO + 1
               END-IF
               COMPUTE FREE-BYTES = RECORD-FREE(1, ROW-NO)
               IF RECORD-USED(1, ROW-NO) > 0 AND FREE-BYTES > 0
                   COMPUTE FU = (U - LRECL - 0.3) / 2.3 * 2
                   MOVE FREE-BYTES TO K
                   PERFORM PRINT-A-NUMBER
                   IF FREE-BYTES < 4
                       COMPUTE OUT-R = OUT-R + INK * 0.5
                       COMPUTE OUT-G = OUT-G + INK * 1.0
                       COMPUTE OUT-B = OUT-B + INK * 0.55
                   ELSE
                       COMPUTE OUT-R = OUT-R + INK * 0.35
                       COMPUTE OUT-G = OUT-G + INK * 0.45
                       COMPUTE OUT-B = OUT-B + INK * 0.55
                   END-IF
               END-IF
           END-IF
      *    the walls of the dataset
           IF V >= -0.12 AND V < DEPTH
              AND ((U < 0 AND U > -0.12) OR (U >= LRECL AND
                   U < LRECL + 0.12))
               COMPUTE OUT-R = 0.16 + 0.1 * FUNCTION SIN(LEVEL-HUE)
               COMPUTE OUT-G = 0.22 + 0.1 * FUNCTION SIN(LEVEL-HUE + 2)
               COMPUTE OUT-B = 0.32 + 0.1 * FUNCTION SIN(LEVEL-HUE + 4)
           END-IF
           IF V < 0 AND V > -0.12 AND U > -0.12 AND U < LRECL + 0.12
               COMPUTE OUT-R = 0.16 + 0.1 * FUNCTION SIN(LEVEL-HUE)
               COMPUTE OUT-G = 0.22 + 0.1 * FUNCTION SIN(LEVEL-HUE + 2)
               COMPUTE OUT-B = 0.32 + 0.1 * FUNCTION SIN(LEVEL-HUE + 4)
           END-IF.

       PAINT-THE-LABEL.
      * The falling field's own line of COBOL, just above it, or just
      * below it at the top of the dataset.
           COMPUTE D = PIECE-ROW + 1.1
           IF D + 0.6 > DEPTH
               COMPUTE D = PIECE-ROW - 0.62
           END-IF
           COMPUTE GLYPH-W = FUNCTION MIN(BYTE-H * 0.5, BYTE-W * 0.95)
           COMPUTE SPOT-Y = ((Y - BOTTOM-AT) / BYTE-H - D)
                          * BYTE-H / GLYPH-W
           COMPUTE SPOT-X = (U - PIECE-COL) * BYTE-W / GLYPH-W
           IF SPOT-Y > 0 AND SPOT-Y <= 1 AND SPOT-X >= 0
               CALL "DRAW-TEXT" USING PIECE-LABEL SPOT INK
               IF INK > 0
                   COMPUTE OUT-R = OUT-R * 0.2 + 0.62
                   COMPUTE OUT-G = OUT-G * 0.2 + 0.8
                   COMPUTE OUT-B = OUT-B * 0.2 + 0.95
               END-IF
           END-IF.

       PRINT-A-NUMBER.
      * K, as two digits, across FU from 0 to 2 and FV from 0 to 1.
           MOVE LETTERS(FUNCTION INTEGER(K / 10) + 17:1)
             TO TWO-CHARS(1:1)
           MOVE LETTERS(FUNCTION MOD(K, 10) + 17:1) TO TWO-CHARS(2:1)
           IF K < 10
               MOVE TWO-CHARS(2:1) TO TWO-CHARS(1:1)
               MOVE " " TO TWO-CHARS(2:1)
           END-IF
           COMPUTE SPOT-X = FU * 1.3 - 0.05
           COMPUTE SPOT-Y = (FV - 0.15) * 1.3
           MOVE 0 TO INK
           IF SPOT-X >= 0 AND SPOT-X < 2
               CALL "DRAW-TEXT" USING TWO-CHARS SPOT INK
           END-IF.

       FINISH.
      * The tube: scanlines, the corners darker, a red cast when the
      * job ends, and the dataset opening from the middle.
           COMPUTE D = 1 - SCANLINES * (0.5 + 0.5
                     * FUNCTION SIN(PIXEL-Y * 3.14159))
           COMPUTE OUT-R = OUT-R * D
           COMPUTE OUT-G = OUT-G * D
           COMPUTE OUT-B = OUT-B * D
           COMPUTE FU = PIXEL-X / SCREEN-W - 0.5
           COMPUTE FV = PIXEL-Y / SCREEN-H - 0.5
           COMPUTE D = 1 - 0.9 * (FU * FU + FV * FV)
           COMPUTE OUT-R = OUT-R * D
           COMPUTE OUT-G = OUT-G * D
           COMPUTE OUT-B = OUT-B * D
           IF ENDED > 0
               COMPUTE D = (OUT-R + OUT-G + OUT-B) / 3
               COMPUTE OUT-R = OUT-R * (1 - ENDED) + ENDED * D * 1.4
               COMPUTE OUT-G = OUT-G * (1 - ENDED) + ENDED * D * 0.35
               COMPUTE OUT-B = OUT-B * (1 - ENDED) + ENDED * D * 0.35
           END-IF
           IF OPENING < 1
               COMPUTE D = 0.15 + 0.85 * OPENING
               COMPUTE OUT-R = OUT-R * D
               COMPUTE OUT-G = OUT-G * D
               COMPUTE OUT-B = OUT-B * D
           END-IF.
