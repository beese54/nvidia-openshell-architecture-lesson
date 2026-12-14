- [ ] Add the model company as a provider, then attach it to the room.
  Why: A new gateway has no provider types built in; one must be imported before a provider of that type can be made. The docs ship example types for several model companies, meant to be copied and adapted.
  Detail: Example profile ids include anthropic, openai, nvidia and openrouter. openshell provider create does not check that the key works.
  Rows: CR3, CR4, CR5, CR74.
