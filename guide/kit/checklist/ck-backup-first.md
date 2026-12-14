- [ ] Before any upgrade of OpenShell, take a backup and know the way back.
  Why: The docs' own upgrade steps are: stop the gateway, back up its database, upgrade every part from the same release. Our addition: Upkeep takes that backup before it applies anything, and shows the way back working once.
  Detail: For SQLite, the .backup command of sqlite3; copying openshell.db on its own is not a backup.
  The page marks this "ours": the guide's own advice, not the docs' words.
  Rows: UP152, UP153, UP154.
