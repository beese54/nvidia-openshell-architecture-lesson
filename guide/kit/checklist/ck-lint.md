- [ ] Check the policy file before using it.
  Why: A local check exists that needs no gateway and fails on an invalid file. Passing it does not show that the room will start.
  Detail: openshell policy lint <file>
  Rows: PL145, PL146.
