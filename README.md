# pi-caffeinated-linux

Keep a Linux machine awake for exactly as long as the Pi agent is working.

Long agent runs outlive a laptop's suspend timer. This extension holds a
`systemd-inhibit` lock for the duration of a run and drops it the moment the
agent settles, so the machine never sleeps mid-turn and never stays awake
afterwards either.

## Behavior

Inhibition follows the agent lifecycle. There is no command to run and no key to
press.

| Pi state | Inhibitor |
| --- | --- |
| An agent run starts (`agent_start`) | held |
| A blocking extension prompt waits for your answer | released |
| You answer the prompt | held again |
| The run settles, including abort or error (`agent_settled`) | released |
| Pi shuts down (`session_shutdown`) | released |

While held, the footer shows `[awake] idle+sleep blocked · <elapsed>`. Aborting
a run with `Esc` releases the inhibitor like any other settle; the key is not
intercepted.

## Install

Pi installs the package straight from this repository. Pin the release tag:

```sh
pi install git:github.com/asmj1108/pi-caffeinated-linux@v0.1.0
```

A source without a ref tracks `main`:

```sh
pi install git:github.com/asmj1108/pi-caffeinated-linux
```

Reload or restart Pi after installing, then check the result:

```sh
pi list
pi update --extensions    # reconcile with the remote ref
```

Remove it with the same source string you installed:

```sh
pi remove git:github.com/asmj1108/pi-caffeinated-linux@v0.1.0
```

## Requirements

- Linux with `systemd-inhibit` on `PATH`
- Pi 0.84 or newer (uses `agent_settled` and the `ui_prompt` events)
- Node.js 22.12 or newer
- No D-Bus session, tray, desktop integration, or runtime dependencies

## How it works

While a run is in flight, the extension spawns:

```sh
systemd-inhibit --what=idle:sleep --who=pi-caffeinated \
  --why="Pi is working" --mode=block cat
```

`cat` reads its stdin and holds the inhibitor by staying alive. Releasing the
lock is nothing more than closing that pipe, which is why there is no signal
handling, no escalation timer, and no cleanup code to get wrong.

## What it blocks

- `idle` — logind no longer treats the session as idle, so there is no idle
  suspend.
- `sleep` — suspend and hibernation requests that go through logind are refused
  while the agent works, including lid-close and desktop-initiated suspend.

Not covered: screen blanking, DPMS, and the lock screen. Your desktop may still
turn the display off; the machine itself stays awake.

`--mode=block` is deliberate. A `block-weak` sleep inhibitor is documented as
not enforced against "operations … owned by the user that also owns the
inhibitor lock", which on a single-user desktop means the desktop's own
automatic suspend still goes through and the machine sleeps anyway. `block` is
the mode that actually holds.

## Crash safety

The inhibitor lives exactly as long as the pipe on the blocker's stdin. If Pi
exits for any reason — `SIGKILL`, an OOM kill, a closed terminal — the kernel
closes the pipe, `cat` sees EOF, and the lock is released. A crashed Pi cannot
leave the machine unable to suspend.

## Diagnostics

```sh
systemd-inhibit --list    # expect a pi-caffeinated row with idle:sleep
```

| Symptom | Check | Action |
| --- | --- | --- |
| Footer never shows `[awake]` | `command -v systemd-inhibit` | Install systemd; the session must run logind |
| A warning appears instead | The footer notification text | The holder reports why it could not start, once per Pi process |
| Lock still held after Pi is gone | `systemd-inhibit --list` | Report it; the pipe design should make this impossible |
| Display turns off mid-run | Desktop power settings | Expected; `idle` does not cover DPMS or the lock screen |

## Development

```sh
npm ci
npm test        # unit tests plus a real systemd-inhibit integration test
npm run check   # tsc --noEmit
```

The integration test takes a real inhibitor for a few hundred milliseconds and
skips itself when logind is unavailable.

## Releasing

Releases are tagged by hand; there is no release automation and no publish
step. Bump `version` in `package.json`, add a `CHANGELOG.md` entry, then:

```sh
npm test
npm run check
git commit -am "chore: release 0.2.0"
git tag -a v0.2.0 -m v0.2.0
git push origin main v0.2.0
gh release create v0.2.0 --generate-notes
```

Tags are `vX.Y.Z` and are the refs users pin with
`pi install git:github.com/asmj1108/pi-caffeinated-linux@v0.2.0`.

## Design notes

- **Lifecycle, not a command.** A slash command has to be remembered and a
  global key binding costs you `Esc`. `agent_start` and `agent_settled` are the
  events that actually describe "the agent is working".
- **No tray.** The previous revision shipped a StatusNotifierItem service, a
  `dbusmenu` implementation, and a `dbus-native` dependency — roughly 750 lines
  and a D-Bus server inside the agent process, for a decoration. The footer
  already shows the state where you are looking.
- **No runtime dependencies.** Everything the extension needs is in Node's
  standard library and the `systemd-inhibit` binary.

## Credits

This is a fork of [nmdra/pi-caffeinated-linux](https://github.com/nmdra/pi-caffeinated-linux),
which is itself a fork of
[tanishqkancharla/pi-caffeinated](https://github.com/tanishqkancharla/pi-caffeinated).
The `systemd-inhibit` invocation, the Linux PATH check, and the idea of
verifying the lock against `systemd-inhibit --list` come from there, as does the
initial KDE tray work that this fork removes. Thanks to both authors.

MIT licensed; see [LICENSE](LICENSE).
