- [ ] Before approving new access, read the rule itself, not the agent's description of it.
  Why: OpenShell drafts a request from every connection it blocks. An approval is added to the room's rules and stays until the room is destroyed and recreated. The docs say to review the rule the command shows, not what the agent says about it.
  Detail: openshell rule get <sandbox> --status pending, then openshell rule approve or openshell rule reject.
  Rows: PL157, PL167, PL182.
