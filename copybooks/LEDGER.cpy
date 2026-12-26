      * LEDGER: the storage of cobrewind's demo program,
      * cobolverse/cobrewind examples/ledger.cbl, as it is there.
       01 WS-TOTAL         PIC S9(7)V99 VALUE 0.
       01 WS-I             PIC 9(2) VALUE 0.
       01 WS-AMOUNTS.
          05 WS-AMT        PIC S9(5)V99 OCCURS 5.
       01 WS-ACCOUNT.
          05 WS-ID         PIC 9(4) VALUE 0.
          05 WS-NAME       PIC X(8) VALUE SPACES.
          05 WS-BAL        PIC S9(5)V99 COMP-3 VALUE 0.
