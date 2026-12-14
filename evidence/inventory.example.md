# EXAMPLE ONLY: an invented machine. Every value below is made up and describes no real computer.

This file shows the shape of the read-only inventory that the Inspector and Upkeep start from. The
real inventory describes one machine and its missing fixes, so it is kept on that machine only:
`evidence/inventory_*.md` is git-ignored, and so is `upkeep/manifest.json`, the parts list made
from it. To start your own, copy this file to `evidence/inventory_<date>.md` and
`upkeep/manifest.example.json` to `upkeep/manifest.json`, then replace every value with what your
machine shows. Read only: install, start or change nothing while you read.

| Component | Seen | How it was read |
|---|---|---|
| Host | Windows 11 with WSL 2 | `wsl.exe -l -v` |
| Distro | Ubuntu 24.04.9 LTS (invented) | `/etc/os-release` |
| Kernel | `6.18.52.3-microsoft-standard-WSL2` (invented) | `uname -r` |
| cgroups | version 2 (`cgroup2fs`) | `stat -fc %T /sys/fs/cgroup` |
| OpenShell | `0.1.2` (deb package `openshell 0.1.2-1`) | `openshell --version`, `dpkg -l` |
| OpenShell binaries | `/usr/bin/openshell`, `/usr/bin/openshell-gateway`, `/usr/bin/openshell-prover` | `ls` |
| Container engine | Docker Engine `29.7.4` (invented) | `GET /version` on the engine socket |
| containerd | `v2.3.2` (invented) | same |
| runc | `1.5.2` (invented) | same |
| docker-init | `0.18.7` (invented) | same |
| Engine socket | the socket's mode, owner and group | `ls -la` |
| Docker CLI in the distro | installed or not | `docker --version` |
| Docker Desktop | present or not, and its version if read | `wsl.exe -l -v`, and the Windows side |

## Not read
List here what could not be read and why (for example, which Linux security modules are active,
when `/sys/kernel/security/lsm` is empty for the account that reads it).

## What this is for
It is the first input for the Inspector and for Upkeep's parts list. Whether each version is
current, supported or affected by a published fix is answered in `tasks/audit_v12/VS.md`, from
sources read on the same day, and not here.
