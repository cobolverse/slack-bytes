       IDENTIFICATION DIVISION.
       PROGRAM-ID. SPARKS.
      *----------------------------------------------------------------
      * Bytes that fly: when a field lands, when a record is written,
      * when a job ABENDs. One vertex for each spark, drawn as a point.
      * The page moves them; this puts them where BOARD puts bytes.
      *----------------------------------------------------------------
       DATA DIVISION.
       LOCAL-STORAGE SECTION.
       01 BYTE-W               COMP-1.
       01 BYTE-H               COMP-1.
       01 LEFT-AT              COMP-1.
       01 BOTTOM-AT            COMP-1.
       01 K                    PIC S9(9) COMP-5.
       01 LIFE                 COMP-1.
       01 KIND                 COMP-1.
       LINKAGE SECTION.
       01 VERTEX.
          05 VERTEX-NO         PIC S9(9) COMP-5.
       01 FRAME.
          05 SCREEN-W          COMP-1.
          05 SCREEN-H          COMP-1.
          05 LRECL             COMP-1.
          05 DEPTH             COMP-1.
          05 SHAKE-X           COMP-1.
          05 SHAKE-Y           COMP-1.
          05 BYTE-SHAPE        COMP-1.
      * x and y in bytes and records, how much life is left, and
      * what it is: the class of its field and the byte it carries.
       01 SPARK-TABLE.
          05 SPARK-ROW         OCCURS 1 TIMES.
             10 SPARK          OCCURS 512 TIMES.
                15 SPARK-X     COMP-1.
                15 SPARK-Y     COMP-1.
                15 SPARK-LIFE  COMP-1.
                15 SPARK-KIND  COMP-1.
       01 CORNER.
          05 CORNER-X          COMP-1.
          05 CORNER-Y          COMP-1.
       01 POINT-SIZE           COMP-1.
       01 SPARK-OUT.
          05 OUT-LIFE          COMP-1.
          05 OUT-KIND          COMP-1.
          05 OUT-SIZE          COMP-1.
       PROCEDURE DIVISION USING VERTEX FRAME SPARK-TABLE CORNER
                                POINT-SIZE SPARK-OUT.
       PLACE-THE-SPARK.
           COMPUTE K = VERTEX-NO + 1
           MOVE SPARK-LIFE(1, K) TO LIFE
           MOVE SPARK-KIND(1, K) TO KIND
           COMPUTE BYTE-W = FUNCTION MIN(SCREEN-W / (LRECL + 3.6),
                            SCREEN-H / ((DEPTH + 1.9) * BYTE-SHAPE))
           COMPUTE BYTE-H = BYTE-W * BYTE-SHAPE
           COMPUTE LEFT-AT = (SCREEN-W - (LRECL + 3.6) * BYTE-W) / 2
                           + 0.6 * BYTE-W
           COMPUTE BOTTOM-AT = (SCREEN-H - (DEPTH + 1.9) * BYTE-H) / 2
                             + 0.3 * BYTE-H
           COMPUTE CORNER-X = (LEFT-AT + SPARK-X(1, K) * BYTE-W
                            + SHAKE-X) / SCREEN-W * 2 - 1
           COMPUTE CORNER-Y = (BOTTOM-AT + SPARK-Y(1, K) * BYTE-H
                            + SHAKE-Y) / SCREEN-H * 2 - 1
           MOVE LIFE TO OUT-LIFE
           MOVE KIND TO OUT-KIND
           IF KIND >= 1000
               COMPUTE POINT-SIZE = BYTE-W * (0.6 + 0.5 * LIFE)
           ELSE
               COMPUTE POINT-SIZE = BYTE-W * (0.12 + 0.3 * LIFE)
           END-IF
           MOVE POINT-SIZE TO OUT-SIZE
           IF LIFE <= 0
               MOVE 0 TO POINT-SIZE
               MOVE -9 TO CORNER-X
           END-IF
           GOBACK.
