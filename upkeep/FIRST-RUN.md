# The first real Upkeep run, step by step

For the person who owns the machine. Nothing here runs by itself: you type each command, read what
it prints, and paste the output back to the assistant (or into `upkeep/log/`) before the next one.
Each stage ends at a point where you can stop for the day and lose nothing.

In the commands, replace `<distro>` with your distribution's name from step A1, and `<drive>` with
a drive that has room for a full copy of it (for example `D:`).

**Before you start:** close anything that uses the Linux side (terminals, editors, running agents).
Stage A stops it. Starting it again also restarts OpenShell's gateway, which rewrites its client
certificate files; that is expected (see `watch/README.md`).

## Stage A: show that the way back works, on a copy (about 30 to 60 minutes)

Nothing is changed. You make a copy, start the copy, look at it, and delete the copy.

| Step | Type this (in Windows PowerShell) | What it does |
|---|---|---|
| A1 | `wsl.exe --list --verbose` | Shows each Linux distribution, whether it runs, and its WSL version. Starts nothing. Note the exact name. |
| A2 | `node watch\inspect.mjs --start-wsl` | The Inspector's report on the machine as it is now, read-only. This is the "before" picture. `--start-wsl` lets it start the Linux side if it is stopped, so it can read what is inside. |
| A3 | `wsl.exe --terminate <distro>` | Stops the Linux side so the copy is clean. Everything in it stops. |
| A4 | `wsl.exe --export <distro> <drive>\upkeep-snapshots\rehearsal.tar` | Writes the whole Linux side into one file. Make the folder first. This can take a while. |
| A5 | `Get-FileHash <drive>\upkeep-snapshots\rehearsal.tar` and `(Get-Item <drive>\upkeep-snapshots\rehearsal.tar).Length` | The file's fingerprint and size, for the record. |
| A6 | `wsl.exe --import <distro>-rehearsal <drive>\upkeep-snapshots\rehearsal-disk <drive>\upkeep-snapshots\rehearsal.tar` | Brings the file back as a SECOND distribution with a new name. Your real one is not touched. |
| A7 | `wsl.exe -d <distro>-rehearsal --exec openshell --version` | Starts the copy and asks it for OpenShell's version: it should match your real one. |
| A8 | `node watch\inspect.mjs --distro <distro>-rehearsal` | The Inspector on the copy. It should find the copy no worse than A2. |
| A9 | `wsl.exe --unregister <distro>-rehearsal` | Deletes the COPY, for good. Check the name ends in `-rehearsal` before pressing Enter. Never run this on your real name. |

Then delete `rehearsal.tar` and the `rehearsal-disk` folder if you want the space back. Paste A1,
A5, A7 and the last lines of A2 and A8 back. If every step worked, the assistant writes
`upkeep/records/rehearsal-snapshot.json`; until that file exists, Upkeep refuses any real change to
a host part.

## Stage B: find out how the container engine was installed (5 minutes, read-only)

Upkeep's steps for Docker Engine, containerd and runc stop at their first step until this is
known. Your package list shows no Docker package, so it came from somewhere else.

| Step | Type this | What it does |
|---|---|---|
| B1 | `wsl.exe -d <distro> --exec sh -c "command -v dockerd containerd runc; ls -l $(command -v dockerd)"` | Where the three programs live. |
| B2 | `wsl.exe -d <distro> --exec sh -c "snap list 2>/dev/null; ls /etc/apt/sources.list.d/"` | Whether they came from a snap or another package source. |
| B3 | `wsl.exe -d <distro> --exec sh -c "systemctl cat docker 2>/dev/null \| head -20"` | How the engine is started, which often names where it came from. |

Paste the output back. The assistant then fills in the first step of each steps file and has it
checked by the tests before anything is offered.

## Stage C and D (guided live, one at a time)

- **C. The self-check room.** The agent's room that may only propose (`upkeep/policy/self-check.yaml`).
  Its policy is written for OpenShell 0.1.12; your machine has 0.1.2, so this comes after the
  OpenShell update, and the first proposal is written by hand and checked the same way.
- **D. The real update.** OpenShell 0.1.2 to 0.1.12 and the container engine, in one window, with a
  fresh snapshot first: `second-opinion.mjs`, `approve.mjs` (you type the phrase), then
  `apply.mjs --real`, which prints each step and waits for you to type `done <step>`. Then go back
  once, start to finish, with `go-back.mjs --real`, and forward again.
