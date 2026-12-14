- [ ] Tell the auditor in advance that this record can have gaps.
  Why: In the docs' own words, collection is best-effort, and neither the local files nor the gateway stream is a complete audit history. After a loss the next batch carries a gap marker; records lost during shutdown leave none.
  Rows: LG72, LG73, LG91.
