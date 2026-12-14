- [ ] Send a copy of the records to a collector that is not on this machine.
  Why: Sending is off by default. Each guard sends its own records straight to the collector, so the collector must be reachable from where the guards run. Records that fail, overflow or are too large are dropped and counted.
  Detail: enabled = true in [openshell.gateway.otlp.ocsf].
  Rows: LG88, LG89, LG90.
