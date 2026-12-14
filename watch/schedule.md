# Running the Inspector on a schedule

The design asks for three times to run the Inspector:

1. **Every week**, from Windows, so a missing report is itself a sign that something stopped.
2. **Before every change** to the setup (an upgrade, a new setting, a new sandbox).
3. **After every change**, to see what the change did.

Nothing here has been set up on this machine. Creating a scheduled task changes the machine, so it
is yours to do. The Inspector itself only reads.

## Weekly, with Windows Task Scheduler

First find where Node.js is installed. In a Windows terminal (PowerShell or Command Prompt):

```
where.exe node
```

It prints something like `C:\Program Files\nodejs\node.exe`. Use that path below.

Then create the task, in the same terminal, as yourself (not as an administrator), on one line:

```
schtasks /Create /TN "OpenShell Inspector" /SC WEEKLY /D MON /ST 09:00 /RL LIMITED /TR "\"C:\Program Files\nodejs\node.exe\" \"C:\Users\<you>\OneDrive\Documents\nvidia_openshell_architectural_diagram\watch\inspect.mjs\""
```

Replace `<you>` with your Windows account folder name, and the Node.js path with the one
`where.exe node` printed.

Word by word:

| Part | What it means |
|---|---|
| `schtasks` | Windows' own tool for scheduled tasks. |
| `/Create` | Make a new task. (It will not replace one with the same name unless you add `/F`; leave `/F` out so nothing is overwritten by accident.) |
| `/TN "OpenShell Inspector"` | The task's name, as it will appear in Task Scheduler. |
| `/SC WEEKLY` | Run it every week. |
| `/D MON` | On Mondays. Any day works; pick one when the computer is usually on. |
| `/ST 09:00` | At 09:00, local time. |
| `/RL LIMITED` | Run with ordinary rights, not as an administrator. The Inspector needs no more. |
| `/TR "..."` | The program to run: Node.js, followed by the Inspector's file. The inner `\"` quotes keep the paths with spaces in one piece. |

There is no `/RU` (another account) and no password: the task runs as you, and only while you are
signed in, because the Inspector reads WSL, which belongs to your Windows session.

To see the task: `schtasks /Query /TN "OpenShell Inspector"`. To run it once now:
`schtasks /Run /TN "OpenShell Inspector"`. To remove it: `schtasks /Delete /TN "OpenShell Inspector"`.

### A choice for you: the distribution will usually be stopped

WSL stops the Linux distribution on its own a little while after the last program in it ends.
So at 09:00 on a Monday the weekly task, as written above, will find it **stopped** most weeks.
The Inspector reads that state first, with `wsl.exe --list --verbose`, which starts nothing. Then:

- **As written (the default): it leaves the distribution stopped.** It changes nothing at all.
  The report's first line says the distribution was stopped and not started, and everything
  inside it (OpenShell, its gateway, its files, the container engine, sandbox policies) is
  "unknown" for that week. What still runs: the WSL version and its kernel (read from Windows),
  Docker Desktop's version, and the advisory sources. Most weeks you would get a short report
  that mostly says "unknown".
- **With `--start-wsl` added** (put it after `inspect.mjs\"` inside the `/TR` quotes, as
  `...\watch\inspect.mjs\" --start-wsl"`): the Inspector starts the stopped distribution by
  running its first read inside it. Starting it starts OpenShell's gateway too, and the gateway,
  as part of its own start-up, rewrites its client certificate files (under
  `~/.config/openshell/gateways/openshell/mtls/`). That is a change to the machine. The report
  then says, before any finding, that the Inspector started the distribution, lists the files
  whose modification time is after the start (by name and time only), and says that the state
  before the start could not be captured, because nothing inside the distribution can be read
  from Windows without starting it. The Inspector never stops it afterwards; WSL does, when idle.

Which to choose is yours to decide. Leaving it stopped keeps the Inspector strictly read-only
but sees little on most weeks; `--start-wsl` sees everything but each run restarts the gateway
and renews its certificate files. A middle way: keep the weekly task as written, and run
`node watch\\inspect.mjs` yourself while you are using OpenShell (the distribution is then
running, and nothing has to be started).

### What a scheduled run also does

- Each run sends about 18 anonymous requests to GitHub, OSV and kernel.org (listed in the report).
  GitHub allows 60 anonymous requests an hour, so a weekly run is far inside that.
- Each run adds one line to `watch/fingerprints.txt`. Commit and push that file now and then: the
  copy off this machine is what makes a changed or deleted report visible.
- A week with no new report and no new line in `watch/fingerprints.txt` is a finding (WP313).

## Before and after a change

In a Windows terminal, in the repository folder:

```
node watch\snapshot.mjs before
node watch\inspect.mjs
node watch\snapshot.mjs after
node watch\snapshot.mjs compare
```

The first and third lines record what the Inspector reads (file names, modes, owners, sizes and
times; hashes of settings files; gateway settings; engine state), and `compare` shows that the
Inspector's own run changed none of it. Then make your change, and run `node watch\inspect.mjs`
again. Compare the two text reports in `watch\reports\`: the findings that moved are what the
change did.

You will be making a change to OpenShell, so the distribution will normally be running. If it is
stopped, the snapshot and the Inspector both leave it stopped and record only that; open your
Ubuntu terminal first (that starts it, by your own hand) if you want the full record.

Without a connection, `node watch\inspect.mjs --offline` uses the saved copy of the advisory feeds
in `watch\cache\` from the last run, and the report says so.
