# Changelog

All notable changes to this project will be documented in this file. See
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) for the format.

## [0.1.0](https://github.com/asmj1108/pi-caffeinated-linux/compare/pi-caffeinated-linux-v0.0.3...v0.1.0) (2026-12-12)

Fork of [nmdra/pi-caffeinated-linux](https://github.com/nmdra/pi-caffeinated-linux),
rewritten around the Pi agent lifecycle and distributed through git instead of
npm.

### Added

- The inhibitor follows the agent run: `agent_start` holds it and
  `agent_settled` releases it, with no command to run.
- A blocking extension prompt releases the inhibitor while a human answer is
  pending and re-acquires it when the prompt is answered.
- Footer status `[awake] idle+sleep blocked · <elapsed>` while the inhibitor is
  held.

### Changed

- The blocker reads stdin until EOF instead of running `sleep infinity`, so a
  `SIGKILL` or OOM kill of Pi releases the inhibitor when the kernel closes the
  pipe.
- Inhibitor mode is `block` for both `idle` and `sleep`. A `block-weak` sleep
  inhibitor is not enforced for operations owned by the same user, so the
  desktop's own automatic suspend would still fire.
- Package renamed from `@nimendra/pi-caffeinated-linux` to
  `pi-caffeinated-linux`.

### Removed

- The `/caffeinate` command and its automatic and manual modes.
- The KDE StatusNotifierItem tray indicator, its `dbusmenu` service, and the
  `dbus-native` dependency. The package has no runtime dependencies.
- The global `Esc` binding; aborting a run releases the inhibitor like any other
  settle.
- The npm publish workflow.

### Fixed

- A crash can no longer leave an orphaned inhibitor that keeps the machine
  awake.

## [0.0.3](https://github.com/nmdra/pi-caffeinated-linux/compare/pi-caffeinated-linux-v0.0.2...pi-caffeinated-linux-v0.0.3) (2026-09-01)

### Bug Fixes

- **footer:** remove unwanted awake quotes ([2f306ca](https://github.com/nmdra/pi-caffeinated-linux/commit/2f306ca8a2b64d91de3656ea68c2dae3f22e4aaa))

## [0.0.2](https://github.com/nmdra/pi-caffeinated-linux/compare/pi-caffeinated-linux-v0.0.1...pi-caffeinated-linux-v0.0.2) (2026-09-01)

### Bug Fixes

- **release:** prepare 0.0.2 publication ([50ede66](https://github.com/nmdra/pi-caffeinated-linux/commit/50ede66909abca243603cfc99549fcfa7fd3bb5a))

## [0.0.1](https://github.com/nmdra/pi-caffeinated-linux/compare/pi-caffeinated-linux-v0.0.1...pi-caffeinated-linux-v0.0.1) (2026-09-01)

### Features

- **linux:** add automatic caffeinate lifecycle ([45721d1](https://github.com/nmdra/pi-caffeinated-linux/commit/45721d1a516510610662beef4f2b0534c92cc084))
- **linux:** add systemd and KDE caffeinate indicators ([01acc8d](https://github.com/nmdra/pi-caffeinated-linux/commit/01acc8dc0e23f5463f4e5edaf7aae59f34656f2e))
