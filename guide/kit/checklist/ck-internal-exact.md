- [ ] Write the service's exact name in the rule, not a pattern.
  Why: A rule with an exact name can reach the private address that name resolves to. A pattern cannot, unless you also list the addresses, and a pattern lets the room ask about every matching name.
  Detail: An exact host; avoid *. allowed_ips is needed for a wildcard host that resolves to a private address.
  Rows: PL47, PL48, PL42.
