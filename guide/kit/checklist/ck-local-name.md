- [ ] Point the agent at the model by its special host name, never at "localhost".
  Why: A model server on the gateway's machine is reached at one special name; the docs' example uses port 11434. The usual names for "this computer" must not be used, and a rule can never allow them.
  Detail: host.openshell.internal, port 11434 over plain HTTP in the documented Ollama example; not 127.0.0.1 or localhost.
  Rows: CR76, CR77, PL50.
