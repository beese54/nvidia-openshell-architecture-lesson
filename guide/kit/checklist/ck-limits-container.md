- [ ] Give the room a ceiling on processor and memory when you create it.
  Why: On Docker and Podman a ceiling of 2,048 processes is on by default, and processor and memory ceilings apply when you set them. The docs do not say whether any processor or memory ceiling applies when you set none.
  Detail: --cpu and --memory when the sandbox is created; sandbox_pids_limit changes the process ceiling.
  The page marks this "the docs do not say": RT81.
  Rows: RT78, RT79.
