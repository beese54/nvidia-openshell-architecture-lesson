- [ ] On every rule that checks requests, write the word that makes it block.
  Why: The default only logs a request that breaks the rule and still sends it. Only the "enforce" setting blocks it.
  Detail: enforcement: enforce on each endpoint; the default is audit.
  Rows: PL70, PL71.
