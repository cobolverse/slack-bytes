      * LAYOUT: storage corner cases that cobls checks against cobc,
      * BIN-SIZES, PACKED-SIZES and REDEFS from cobolverse/cobls
      * tests/corpus/layout.cbl, as they are there.
       01 BIN-SIZES.
          05 B1  PIC 9      COMP.
          05 B2  PIC S99    COMP.
          05 B3  PIC 999    COMP.
          05 B4  PIC S9(4)  COMP.
          05 B5  PIC 9(5)   COMP.
          05 B6  PIC S9(6)  COMP.
          05 B7  PIC 9(7)   COMP.
          05 B9  PIC S9(9)  COMP.
          05 B10 PIC 9(10)  COMP.
          05 B12 PIC S9(12) COMP.
          05 B15 PIC 9(15)  BINARY.
          05 B18 PIC S9(18) COMP-4.
          05 N3  PIC 9(3)   COMP-5.
          05 N7  PIC S9(7)  COMP-5.
       01 PACKED-SIZES.
          05 P1  PIC 9      COMP-3.
          05 P2  PIC S99    COMP-3.
          05 P4  PIC 9(4)   PACKED-DECIMAL.
          05 P9  PIC S9(7)V99 COMP-3.
          05 P18 PIC S9(18) COMP-3.
       01 REDEFS.
          05 R-DATE         PIC 9(8).
          05 R-PARTS REDEFINES R-DATE.
             10 R-YYYY      PIC 9(4).
             10 R-MM        PIC 99.
             10 R-DD        PIC 99.
          05 R-SHORT REDEFINES R-DATE PIC X(3).
          05 R-AFTER        PIC X(2).
          05 R-LONG         PIC X(4).
          05 R-LONGER REDEFINES R-LONG PIC X(2).
          05 R-END          PIC X.
       01 RAW-REDEFS REDEFINES REDEFS PIC X(25).
