      * CUSTOMER: the record that cobls shows off in its hovers,
      * cobolverse/cobls site/customer.cbl, as it is there.
       01 CUST-REC.
          05 CUST-ID           PIC 9(6).
          05 CUST-NAME         PIC X(20).
          05 CUST-BALANCE      PIC S9(7)V99 COMP-3.
          05 CUST-SINCE        PIC 9(8).
          05 CUST-SINCE-PARTS REDEFINES CUST-SINCE.
             10 SINCE-YEAR     PIC 9(4).
             10 SINCE-MONTH    PIC 99.
             10 SINCE-DAY      PIC 99.
          05 CUST-ORDERS       PIC 9(3) COMP.
          05 CUST-HISTORY OCCURS 4 TIMES.
             10 MONTH-TOTAL    PIC S9(5)V99 COMP-3.
             10 MONTH-COUNT    PIC 9(4) COMP.
          05 CUST-STATUS       PIC X.
             88 IS-ACTIVE      VALUE "A".
