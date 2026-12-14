- [ ] Check that the machine has Podman version 5 and its newer resource-control system.
  Why: The Podman choice needs Podman 5.x, cgroups v2 and a running Podman user socket. OpenShell stops with an error when the machine is not on cgroups v2.
  Detail: Podman 5.x, cgroups v2, an active Podman user socket.
  Rows: RT23, UP109.
