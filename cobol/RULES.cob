       IDENTIFICATION DIVISION.
       PROGRAM-ID. RULES.
      *----------------------------------------------------------------
      * The rules of Slack Bytes. The page runs this with cobgl's
      * JavaScript back end, once for every question it has:
      *
      *   OP-LAND   Where does a piece come to rest? A field stops on
      *             the highest byte under it. A REDEFINES sinks one
      *             row further and shares the storage it lands on.
      *   OP-WRITE  A record goes out, full, or padded with slack
      *             bytes when the player asks. Is every field in it
      *             what its PICTURE says? A zoned or packed number
      *             with other bytes in it is a data exception: S0C7.
      *             If it is clean, what does the WRITE score?
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
      * What a byte is worth, and what a block of records is worth.
       01 POINTS-PER-BYTE      PIC 9(4) COMP-5 VALUE 10.
       01 FIELD-BONUS          PIC 9(4) COMP-5 VALUE 25.
       01 REDEFINES-BONUS      PIC 9(4) COMP-5 VALUE 150.
       01 BLOCK-LIMIT          PIC 9(4) COMP-5 VALUE 8.
      * What a byte of slack costs, when a record goes out padded.
       01 SLACK-COST           PIC 9(4) COMP-5 VALUE 15.
       LOCAL-STORAGE SECTION.
       01 ROW-NO               PIC S9(4) COMP-5.
       01 COL-NO               PIC S9(4) COMP-5.
       01 TOP-ROW              PIC S9(4) COMP-5.
       01 FIELD-NO             PIC S9(4) COMP-5.
       01 BYTE-NO              PIC S9(4) COMP-5.
       01 LAST-BYTE            PIC S9(4) COMP-5.
       01 THE-BYTE             PIC S9(4) COMP-5.
       01 HIGH-NIBBLE          PIC S9(4) COMP-5.
       01 LOW-NIBBLE           PIC S9(4) COMP-5.
       01 BLOCKING             PIC S9(4) COMP-5.
       LINKAGE SECTION.
       01 ASK.
          05 OP                PIC 9 COMP-5.
             88 OP-LAND        VALUE 1.
             88 OP-WRITE       VALUE 2.
          05 LRECL             PIC S9(4) COMP-5.
          05 ROWS              PIC S9(4) COMP-5.
          05 PIECE-COL         PIC S9(4) COMP-5.
          05 PIECE-WIDTH       PIC S9(4) COMP-5.
          05 PIECE-REDEFINES   PIC 9 COMP-5.
          05 FIELD-COUNT       PIC S9(4) COMP-5.
          05 REDEFINES-COUNT   PIC S9(4) COMP-5.
          05 STREAK            PIC S9(4) COMP-5.
          05 LEVEL-NO          PIC S9(4) COMP-5.
          05 SLACK-BYTES       PIC S9(4) COMP-5.
       01 ANSWER.
          05 LAND-ROW          PIC S9(4) COMP-5.
          05 BAD-FIELD         PIC S9(4) COMP-5.
          05 BAD-BYTE          PIC S9(4) COMP-5.
          05 POINTS            PIC S9(9) COMP-5.
      * Which bytes are taken, row 1 at the bottom.
       01 STORAGE.
          05 STORAGE-ROW       OCCURS 24 TIMES.
             10 TAKEN          PIC 9 COMP-5 OCCURS 32 TIMES.
      * The record being written, and the fields that share it.
       01 RECORD-AREA.
          05 RECORD-BYTE       PIC S9(4) COMP-5 OCCURS 32 TIMES.
       01 FIELD-LIST.
          05 FIELD-ENTRY       OCCURS 64 TIMES.
             10 FIELD-START    PIC S9(4) COMP-5.
             10 FIELD-LENGTH   PIC S9(4) COMP-5.
             10 FIELD-CLASS    PIC 9 COMP-5.
                88 CLASS-TEXT  VALUE 1.
                88 CLASS-ZONED VALUE 2.
                88 CLASS-PACKED VALUE 3.
                88 CLASS-BINARY VALUE 4.
             10 FIELD-SIGNED   PIC 9 COMP-5.
       PROCEDURE DIVISION USING ASK ANSWER STORAGE RECORD-AREA
                                FIELD-LIST.
       ANSWER-THE-QUESTION.
           EVALUATE TRUE
               WHEN OP-LAND
                   PERFORM FIND-THE-LANDING
               WHEN OP-WRITE
                   PERFORM CHECK-THE-RECORD
                   IF BAD-FIELD = 0
                       PERFORM SCORE-THE-WRITE
                   END-IF
           END-EVALUATE
           GOBACK.

       FIND-THE-LANDING.
      * The row above the highest taken byte under the piece.
           MOVE 0 TO TOP-ROW
           PERFORM VARYING COL-NO FROM PIECE-COL BY 1
                   UNTIL COL-NO >= PIECE-COL + PIECE-WIDTH
               PERFORM VARYING ROW-NO FROM ROWS BY -1
                       UNTIL ROW-NO <= TOP-ROW
                   IF TAKEN(ROW-NO, COL-NO) = 1
                       MOVE ROW-NO TO TOP-ROW
                   END-IF
               END-PERFORM
           END-PERFORM
           COMPUTE LAND-ROW = TOP-ROW + 1
           IF PIECE-REDEFINES = 1 AND TOP-ROW > 0
               MOVE TOP-ROW TO LAND-ROW
           END-IF.

       CHECK-THE-RECORD.
           MOVE 0 TO BAD-FIELD BAD-BYTE
           PERFORM VARYING FIELD-NO FROM 1 BY 1
                   UNTIL FIELD-NO > FIELD-COUNT OR BAD-FIELD > 0
               EVALUATE TRUE
                   WHEN CLASS-ZONED(FIELD-NO)
                       PERFORM CHECK-ZONED
                   WHEN CLASS-PACKED(FIELD-NO)
                       PERFORM CHECK-PACKED
               END-EVALUATE
           END-PERFORM.

       CHECK-ZONED.
      * Every byte a digit, X"30" to X"39". The last one may carry
      * the sign, X"70" to X"79", when the PICTURE has an S.
           COMPUTE LAST-BYTE = FIELD-START(FIELD-NO)
                             + FIELD-LENGTH(FIELD-NO) - 1
           PERFORM VARYING BYTE-NO FROM FIELD-START(FIELD-NO) BY 1
                   UNTIL BYTE-NO > LAST-BYTE OR BAD-FIELD > 0
               MOVE RECORD-BYTE(BYTE-NO) TO THE-BYTE
               IF THE-BYTE < 48 OR THE-BYTE > 57
                   IF BYTE-NO = LAST-BYTE
                      AND FIELD-SIGNED(FIELD-NO) = 1
                      AND THE-BYTE >= 112 AND THE-BYTE <= 121
                       CONTINUE
                   ELSE
                       MOVE FIELD-NO TO BAD-FIELD
                       MOVE BYTE-NO TO BAD-BYTE
                   END-IF
               END-IF
           END-PERFORM.

       CHECK-PACKED.
      * A digit in every half byte, and a sign, A to F, in the last.
           COMPUTE LAST-BYTE = FIELD-START(FIELD-NO)
                             + FIELD-LENGTH(FIELD-NO) - 1
           PERFORM VARYING BYTE-NO FROM FIELD-START(FIELD-NO) BY 1
                   UNTIL BYTE-NO > LAST-BYTE OR BAD-FIELD > 0
               COMPUTE HIGH-NIBBLE =
                       FUNCTION INTEGER(RECORD-BYTE(BYTE-NO) / 16)
               COMPUTE LOW-NIBBLE =
                       FUNCTION MOD(RECORD-BYTE(BYTE-NO), 16)
               IF HIGH-NIBBLE > 9
                   MOVE FIELD-NO TO BAD-FIELD
               END-IF
               IF BYTE-NO = LAST-BYTE
                   IF LOW-NIBBLE < 10
                       MOVE FIELD-NO TO BAD-FIELD
                   END-IF
               ELSE
                   IF LOW-NIBBLE > 9
                       MOVE FIELD-NO TO BAD-FIELD
                   END-IF
               END-IF
               IF BAD-FIELD > 0
                   MOVE BYTE-NO TO BAD-BYTE
               END-IF
           END-PERFORM.

       SCORE-THE-WRITE.
      * Bytes, and fields, times the level, times how many full
      * records have gone out in a row without a drop that wrote
      * nothing. A padded record is never part of a block, and every
      * byte of slack in it costs.
           COMPUTE BLOCKING = FUNCTION MIN(STREAK, BLOCK-LIMIT)
           IF BLOCKING < 1 OR SLACK-BYTES > 0
               MOVE 1 TO BLOCKING
           END-IF
           COMPUTE POINTS = ((LRECL - SLACK-BYTES) * POINTS-PER-BYTE
                          + FIELD-COUNT * FIELD-BONUS
                          + REDEFINES-COUNT * REDEFINES-BONUS
                          - SLACK-BYTES * SLACK-COST)
                          * LEVEL-NO * BLOCKING
           IF POINTS < 0
               MOVE 0 TO POINTS
           END-IF.
