# pi-caffeinated-linux

A Linux-only Pi extension that keeps the machine awake with `systemd-inhibit`
for exactly as long as the agent is working.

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

## Crash safety

The blocker is `systemd-inhibit … cat`, and the inhibitor lives exactly as long
as the pipe on that process's stdin. If Pi exits for any reason — `SIGKILL`, an
OOM kill, a closed terminal — the kernel closes the pipe, `cat` sees EOF, and
the inhibitor is released. There is no signal handler to miss and no orphaned
`sleep infinity` that can keep the machine awake after Pi is gone.

## Requirements

- Linux with `systemd-inhibit` on `PATH`
- Node.js 22.12 or newer
- No D-Bus session, tray, or desktop integration

## Install

From a checkout:

```sh
pi install /path/to/pi-caffeinated-linux
```

From npm:

```sh
pi install npm:@nimendra/pi-caffeinated-linux
```

Reload or restart Pi after installing.

## What it blocks

The inhibitor is `--what=idle:sleep --mode=block`:

- `idle` — logind no longer treats the session as idle, so there is no idle
  suspend.
- `sleep` — suspend and hibernation requests that go through logind are refused
  while the agent works, including lid-close and desktop-initiated suspend.

Not covered: screen blanking, DPMS, and the lock screen. Your desktop may still
turn the display off; the machine itself stays awake.

`--mode=block` is deliberate. A `block-weak` sleep inhibitor is documented as not
enforced against "operations … owned by the user that also owns the inhibitor
lock", which on a single-user desktop means the desktop's own automatic suspend
still goes through and the machine sleeps anyway. `block` is the mode that
actually holds.

## Diagnostics

```sh
systemd-inhibit --list    # expect a pi-caffeinated row with idle:sleep
```

If the footer never appears, check `command -v systemd-inhibit` and that the
session runs systemd-logind. A failure is reported once per Pi process in the
footer notification area.

## License

MIT

## Origin

Fork of [nmdra/pi-caffeinated-linux](https://github.com/nmdra/pi-caffeinated-linux),
itself a fork of
[tanishqkancharla/pi-caffeinated](https://github.com/tanishqkancharla/pi-caffeinated).
This version replaces the `/caffeinate` command and the KDE StatusNotifier tray
with lifecycle-driven inhibition and drops the `dbus-native` dependency.
