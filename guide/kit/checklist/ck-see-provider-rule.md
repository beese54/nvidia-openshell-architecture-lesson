- [ ] Look at the full set of rules the room enforces, including the ones providers added.
  Why: What the room enforces is your policy plus the network rules of every attached provider. The two are added together: a request is allowed when either one allows it.
  Detail: openshell policy get <sandbox> --full shows the effective policy; --base shows only yours.
  Rows: PL138, PL139.
