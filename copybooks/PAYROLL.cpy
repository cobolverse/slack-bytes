      * PAYROLL: the storage of Punchcard's payroll step,
      * cobolverse/punchcard examples/payroll.cbl, as it is there
      * (without COPY ACTIONS, which is 4,224 bytes of GitHub).
       01  WS-RAISE-TEXT              PIC X(16).
       01  WS-RAISE-PCT               PIC 9(3)V99 VALUE 3.50.
       01  WS-YEAR-TEXT               PIC X(16).
       01  WS-FISCAL-YEAR             PIC 9(4)    VALUE 2026.
       01  WS-STAFF-TABLE.
           05  FILLER  PIC X(30) VALUE "GRACE HOPPER        0007500000".
           05  FILLER  PIC X(30) VALUE "JEAN SAMMET         0006900000".
           05  FILLER  PIC X(30) VALUE "BOB BEMER           0006250050".
           05  FILLER  PIC X(30) VALUE "MARY HAWES          0006100025".
           05  FILLER  PIC X(30) VALUE "HOWARD BROMBERG     0005800099".
       01  WS-STAFF REDEFINES WS-STAFF-TABLE.
           05  WS-EMP OCCURS 5 TIMES INDEXED BY EMP-IX.
               10  WS-EMP-NAME        PIC X(20).
               10  WS-EMP-SALARY      PIC 9(8)V99.
       01  WS-NEW-SALARY              PIC 9(8)V99    COMP-3.
       01  WS-OLD-TOTAL               PIC 9(10)V99   COMP-3 VALUE 0.
       01  WS-NEW-TOTAL               PIC 9(10)V99   COMP-3 VALUE 0.
       01  WS-HEADCOUNT               PIC 9(4)       VALUE 0.
       01  WS-SHOW-OLD                PIC $$$,$$$,$$9.99.
       01  WS-SHOW-NEW                PIC $$$,$$$,$$9.99.
       01  WS-SHOW-TOTAL              PIC $$$,$$$,$$9.99.
       01  WS-SHOW-PCT                PIC ZZ9.99.
       01  WS-PLAIN-TOTAL             PIC 9(10).99.
       01  WS-SHOW-COUNT              PIC Z(3)9.
