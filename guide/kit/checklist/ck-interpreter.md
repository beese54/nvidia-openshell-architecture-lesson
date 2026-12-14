- [ ] Find the real location of the program that fetches packages, and expect to name what runs it.
  Why: A script runs as its interpreter, so the rule must list the interpreter, and then any program that interpreter runs can use the rule. The docs say to list the real path, not a shortcut that points to it.
  Detail: For pip, the Python interpreter. List the path the kernel reports, not a symlink.
  Rows: PL105, PL106.
