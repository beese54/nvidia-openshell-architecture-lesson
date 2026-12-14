# Lessons

## 2026-12-14: a first-pass finding is not a fact until someone has tried to break it
- **What happened:** eight agents wrote 1,117 evidence rows, and a script confirmed every quoted line was at the cited place. I passed several of their findings to the author as facts. A second round of reviewers then found that about one row in eight overstated or mis-scoped its source, though no quote was invented. Three things I had already said were wrong: that OpenShell "cannot tell" whether a cluster enforces its network rule (the source says only that Kubernetes does not verify it), that going back after a gateway upgrade was "ours, not OpenShell's" (backup and restore is documented), and a placeholder said to be guessable (it came from a unit-test string).
- **Rule:** a quote being present proves the words exist, not that they support the claim. Check both, separately.
- **Rule:** until a row has been reviewed, report it as "the first pass says", not as a finding. Say the review is still to come.
- **Rule:** when a review overturns something already told to the author, say so in the next message, with the corrected statement.
- **Rule:** read the reviewer's "not opened" list. An unopened row is not a reviewed row.

## 2026-12-14: a "read-only" proof must start before the first thing that could change the machine
- **What happened:** the Inspector's before-and-after comparison came out identical, yet its run was not read-only. Its own "before" snapshot was the first command inside WSL, which started the stopped distribution; OpenShell's gateway started with it and rewrote its client certificate files. The snapshot was taken after that, so the comparison could not see it, and the report said the distribution was "already running". The first inventory of this machine had started the same distribution the same way.
- **Rule:** find out the state with commands that cannot change it (here `wsl.exe --list --verbose`) before running anything else. A check's own preparation can be the change.
- **Rule:** a tool that would have to start something to look at it does not start it by default. It says what it could not see, and starting is an opt-in that the report states plainly with what it changed.
- **Rule:** never read a file that may hold a secret in full and filter afterwards. Ask only for the names, or for the specific values known to be safe.
- **Rule:** in review, read what a tool reports about its own side effects as closely as its findings.

## 2026-12-14: scan for secrets before the first commit, not after the author asks
- **What happened:** three commits were made on a new branch before any secret scan existed. The author then asked that no credentials reach GitHub. The scan found nothing in those commits, but that was luck in the order of work.
- **Rule:** on a project that will be pushed to a public repository, the secret scan and its commit hook go in before the first commit of new work.
- **Rule:** the scan covers personal details too (e-mail addresses, home-folder paths, machine-specific names kept in an uncommitted list), and every exception is written down with its reason.
- **Rule:** prove the hook refuses a planted secret; a hook that has never blocked anything is untested.
- **Rule:** a list of the fixes a real machine is missing is sensitive. It stays out of a public repository until the machine is patched or the author decides otherwise.

## 2026-11-19: test a walkthrough the way a reader uses it
- **What happened:** the first version of the "Start here" tour showed only the current step's number on the map. Clicking that number restarted the tour, so the reader saw "1" and nothing else. The self-test passed because it called `setScenario()` directly instead of clicking.
- **Rule:** for any guided or step-through UI, simulate the clicks a reader would make (the start button, the visible marker, Next, the arrow keys) and check that the step changes. Anything on screen that looks clickable must move the reader forward, never back to the start.
- **Rule:** a walkthrough should show where it is going, not only where it is: show all the steps, mark the current one and the next one.

## 2026-12-14: a hover that passes once can still flicker
- **What happened:** the author found the setup plan blinking under the mouse: hovering a box changed the height of the explanation, and the hovered box moved. The self-test hovered each box once and read the text, so it passed. The explanation also sat below the figure, so a reader scrolled back and forth between them.
- **Rule:** for every hover, test stability over time: hover, wait more than a second, and check that the hovered element has not moved and the reading changed exactly once. A hover must never change the layout around the thing hovered.
- **Rule:** a figure and its explanation belong on the same screen. Measure that both are inside the viewport at the target sizes; reserve the explanation's space at a fixed size rather than letting it grow under the figure.
