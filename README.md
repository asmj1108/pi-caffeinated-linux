# pi-caffeinated-linux

Keep your Linux machine awake while the Pi agent is working.

Long agent runs outlive a laptop's suspend timer. This extension holds a
`systemd-inhibit` lock for the duration of a run and drops it the moment the
agent settles, so the machine never sleeps mid-turn and never stays awake
afterwards either.

## Usage

There is nothing to run. The lock follows the agent:

| Pi state | Inhibitor |
| --- | --- |
| An agent run starts | held |
| A prompt waits for your answer | released |
| You answer the prompt | held again |
| The run settles, aborts, or errors | released |

While held, the footer shows `[awake] idle+sleep blocked · 12s`. Pressing `Esc`
to abort a run releases the lock like any other settle; the key is not
intercepted.

## Install

```sh
pi install git:github.com/asmj1108/pi-caffeinated-linux@v0.1.0
```

Drop `@v0.1.0` to track `main`. Reload or restart Pi afterwards, then check
`pi list`, update with `pi update --extensions`, and remove with
`pi remove <the same source>`.

## Requirements

- Linux with `systemd-inhibit` available (systemd and logind)
- Pi 0.84 or newer
- Node.js 22.12 or newer

## What it blocks

`idle` and `sleep` while the agent works: no idle suspend, and suspend or
hibernate requests through logind are refused, including lid-close. Screen
blanking, DPMS, and the lock screen are not affected.

A crashed Pi cannot leave the lock behind. The inhibitor dies with the process
that holds it, even on `SIGKILL`.

## Diagnostics

```sh
systemd-inhibit --list    # expect a pi-caffeinated row with idle:sleep
```

If the footer never appears, check `command -v systemd-inhibit`. A failure to
start is reported once as a footer notification.

## Contributing

See [AGENTS.md](AGENTS.md) for the internals, invariants, and release steps.

## Credits

A fork of [nmdra/pi-caffeinated-linux](https://github.com/nmdra/pi-caffeinated-linux),
which is itself a fork of
[tanishqkancharla/pi-caffeinated](https://github.com/tanishqkancharla/pi-caffeinated).
The `systemd-inhibit` invocation and the Linux PATH check come from there.

MIT licensed; see [LICENSE](LICENSE).
