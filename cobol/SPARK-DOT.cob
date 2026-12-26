       IDENTIFICATION DIVISION.
       PROGRAM-ID. SPARK-DOT.
      *----------------------------------------------------------------
      * One spark. A kind under 1000 is a glowing dot in the colour of
      * its field's class. From 1000 up it is a byte, 1000 times its
      * class plus the byte, drawn as its character.
      *----------------------------------------------------------------
       DATA DIVISION.
       LOCAL-STORAGE SECTION.
       01 CLASS-NO             PIC S9(4) COMP-5.
       01 K                    PIC S9(4) COMP-5.
       01 D                    COMP-1.
       01 GLOW                 COMP-1.
       01 INK-R                COMP-1.
       01 INK-G                COMP-1.
       01 INK-B                COMP-1.
       01 ONE-CHAR             PIC X.
       01 SPOT.
          05 SPOT-X            COMP-1.
          05 SPOT-Y            COMP-1.
       01 INK                  COMP-1.
       LINKAGE SECTION.
       01 LETTERS              PIC X(95).
       01 SPARK-OUT.
          05 OUT-LIFE          COMP-1.
          05 OUT-KIND          COMP-1.
          05 OUT-SIZE          COMP-1.
       01 POINT-AT.
          05 AT-X              COMP-1.
          05 AT-Y              COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
          05 OUT-A             COMP-1.
       PROCEDURE DIVISION USING LETTERS SPARK-OUT POINT-AT COLOR-OUT.
       SHINE.
           IF OUT-KIND >= 1000
               COMPUTE CLASS-NO = FUNCTION INTEGER(OUT-KIND / 1000)
               COMPUTE K = FUNCTION MOD(OUT-KIND, 1000)
           ELSE
               COMPUTE CLASS-NO = FUNCTION INTEGER(OUT-KIND + 0.5)
               MOVE 0 TO K
           END-IF
           EVALUATE CLASS-NO
               WHEN 1
                   MOVE 1.0 TO INK-R
                   MOVE 0.72 TO INK-G
                   MOVE 0.28 TO INK-B
               WHEN 2
                   MOVE 0.3 TO INK-R
                   MOVE 0.86 TO INK-G
                   MOVE 1.0 TO INK-B
               WHEN 3
                   MOVE 0.42 TO INK-R
                   MOVE 1.0 TO INK-G
                   MOVE 0.5 TO INK-B
               WHEN 4
                   MOVE 0.78 TO INK-R
                   MOVE 0.5 TO INK-G
                   MOVE 1.0 TO INK-B
               WHEN 5
                   MOVE 1.0 TO INK-R
                   MOVE 0.2 TO INK-G
                   MOVE 0.25 TO INK-B
               WHEN OTHER
                   MOVE 0.9 TO INK-R
                   MOVE 0.95 TO INK-G
                   MOVE 1.0 TO INK-B
           END-EVALUATE
           IF K > 32 AND K < 127
               COMPUTE SPOT-X = AT-X
               COMPUTE SPOT-Y = 1 - AT-Y
               MOVE LETTERS(K - 31:1) TO ONE-CHAR
               CALL "DRAW-TEXT" USING ONE-CHAR SPOT INK
               COMPUTE GLOW = INK * OUT-LIFE
           ELSE
               COMPUTE D = (AT-X - 0.5) * (AT-X - 0.5)
                         + (AT-Y - 0.5) * (AT-Y - 0.5)
               COMPUTE GLOW = FUNCTION MAX(0, 1 - D * 4)
               COMPUTE GLOW = GLOW * GLOW * OUT-LIFE
           END-IF
           COMPUTE OUT-R = INK-R * GLOW
           COMPUTE OUT-G = INK-G * GLOW
           COMPUTE OUT-B = INK-B * GLOW
           MOVE GLOW TO OUT-A
           GOBACK.
