- [ ] Read the record before you delete a room or restart OpenShell.
  Why: Without export, the gateway holds the last 2,000 lines for each room in memory only. They are lost when the gateway restarts or the room is deleted.
  Detail: openshell logs with --tail, --source, --level or --since.
  Rows: LG67, LG68.
