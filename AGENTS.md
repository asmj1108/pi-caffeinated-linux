# AGENTS.md

Contributor notes for pi-caffeinated-linux: a Pi extension that holds a
`systemd-inhibit` lock while the agent is working.

## Layout

- `caffeinate.ts` — Pi event wiring, state flags, footer status
- `linux-awake.ts` — inhibitor process, PATH check, formatting
- `test/` — unit tests plus a real-inhibitor integration test

Scripts are in `package.json`. There is no build step and no runtime
dependency; Pi loads the TypeScript sources directly.

## Invariants

These carry the extension's only real guarantee. Change them deliberately.

- **The blocker reads stdin to EOF.** It is `systemd-inhibit … cat`, so the
  kernel closes the pipe when Pi dies for any reason and the lock dies with it.
  Keep `stdio[0]` a pipe and release with `child.stdin.end()`. No exit handler,
  no `SIGTERM`, no escalation timer — their absence is the design.
- **Mode is `block`.** `block-weak` is documented as not enforced against
  operations owned by the user that also owns the lock, so a same-user desktop
  suspend goes through and the machine sleeps anyway. `systemd-inhibit` takes
  one `--mode` per process, so per-`what` modes would need two processes.
- **`systemd-inhibit` closes fds ≥ 3** (`FORK_CLOSE_ALL_FDS`). The hold pipe
  reaches the blocker on stdin only; an attempt to pass fd 3 arrives closed.
- **Trigger on lifecycle, not a command.** `agent_start` holds,
  `agent_settled` releases, `ui_prompt_start`/`ui_prompt_end` release while a
  human answer is pending. State is two flags in `caffeinate.ts`; `sync()`
  reconciles the holder with them and is safe to call on every event.

## Pi compatibility

`agent_settled` and the `ui_prompt_*` events need Pi 0.84+. The published peer
types can lag the runtime, so the event names are cast once through
`LifecycleEvent` in `caffeinate.ts`; `peerDependencies` states the real
minimum. Unknown event names are stored and never fire, so an older runtime
degrades to "no lock" rather than an error.

## Testing

`npm test` runs the unit tests plus an integration test that takes a real
inhibitor for a few hundred milliseconds. It skips itself when logind is
unavailable. Confirm behaviour with `systemd-inhibit --list`: a lock appears
during a run, and nothing is left afterwards.

## Releasing

Manual; there is no release automation and no publish step. `CHANGELOG.md` is
hand-written.

```sh
# bump version in package.json, add a CHANGELOG.md entry
npm test
git commit -am "chore: release X.Y.Z"
git tag -a vX.Y.Z -m vX.Y.Z
git push origin main vX.Y.Z
gh release create vX.Y.Z --generate-notes
```

Tags are `vX.Y.Z` and are the refs users pin.

## Out of scope

Deliberate removals. Restore one only with a reason.

- `/caffeinate` command and manual mode — lifecycle events cover it.
- KDE tray, StatusNotifierItem, `dbusmenu`, `dbus-native` — 750 lines and a
  D-Bus server inside the agent process, for a decoration the footer already
  shows.
- npm publishing and release automation.
- A global `Esc` binding — it costs the agent's primary interrupt.
