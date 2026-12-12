/** Linux systemd-inhibit backend: hold an inhibitor while Pi is working. */

import { accessSync, constants, statSync } from "node:fs";
import { delimiter, join } from "node:path";
import { spawn, type ChildProcess } from "node:child_process";

/**
 * The blocker command reads its stdin until EOF instead of sleeping forever.
 * The kernel closes that pipe when Pi exits for any reason, including SIGKILL,
 * so a crash cannot leave an orphan that keeps the machine awake. Releasing the
 * inhibitor is therefore just `stdin.end()`: no signals, no escalation timer.
 */
export const INHIBIT_COMMAND = {
  cmd: "systemd-inhibit",
  args: [
    "--what=idle:sleep",
    "--who=pi-caffeinated",
    "--why=Pi is working",
    "--mode=block",
    "cat",
  ],
  label: "systemd-inhibit",
};

export type InhibitCommand = { cmd: string; args: string[]; label?: string };

export type InhibitSpawnOptions = { stdio: ("pipe" | "ignore")[] };

export type InhibitSpawn = (
  command: string,
  args: string[],
  options: InhibitSpawnOptions,
) => ChildProcess;

export type SleepInhibitorOptions = {
  command?: InhibitCommand;
  spawnProcess?: InhibitSpawn;
  /** Called when the blocker fails to start or exits while still needed. */
  onError?: (error: Error) => void;
};

export interface Inhibitor {
  readonly held: boolean;
  acquire(): boolean;
  release(): void;
}

/**
 * A single inhibitor process, held for as long as it is needed.
 *
 * `acquire()` and `release()` are synchronous: spawning is the only work, and
 * spawn failures that cannot be reported synchronously arrive through
 * `onError`, at which point `held` is already false again.
 */
export class SleepInhibitor implements Inhibitor {
  private child: ChildProcess | null = null;
  private readonly command: InhibitCommand;
  private readonly spawnProcess: InhibitSpawn;
  private readonly onError?: (error: Error) => void;

  public constructor(options: SleepInhibitorOptions = {}) {
    this.command = options.command ?? INHIBIT_COMMAND;
    this.spawnProcess = options.spawnProcess ?? (spawn as InhibitSpawn);
    this.onError = options.onError;
  }

  public get held(): boolean {
    return this.child !== null;
  }

  /** The systemd-inhibit process id, as shown by `systemd-inhibit --list`. */
  public get pid(): number | undefined {
    return this.child?.pid;
  }

  public acquire(): boolean {
    if (this.child) return true;

    let child: ChildProcess;
    try {
      child = this.spawnProcess(this.command.cmd, this.command.args, {
        stdio: ["pipe", "ignore", "ignore"],
      });
    } catch (error) {
      this.report(error);
      return false;
    }

    this.child = child;
    // A blocker that exits before we release closes the pipe first; the write
    // side must not turn that into an unhandled stream error.
    child.stdin?.on("error", () => undefined);

    child.once("error", (error) => {
      if (this.child !== child) return;
      this.child = null;
      this.report(error);
    });
    child.once("exit", (code, signal) => {
      if (this.child !== child) return;
      this.child = null;
      this.report(
        new Error(
          `${this.command.label ?? this.command.cmd} exited (${signal ?? `code ${code ?? "unknown"}`})`,
        ),
      );
    });

    return true;
  }

  public release(): void {
    const child = this.child;
    if (!child) return;

    // Clear the reference first: the exit handler treats a still-current child
    // as an unexpected exit, and this one is expected.
    this.child = null;
    try {
      child.stdin?.end();
    } catch {
      // The pipe is already gone, and with it the inhibitor.
    }
  }

  private report(error: unknown): void {
    try {
      this.onError?.(error instanceof Error ? error : new Error(String(error)));
    } catch {
      // Diagnostics must never break the extension.
    }
  }
}

/** Check whether a Linux command can be found on the supplied PATH. */
export function isExecutableAvailable(
  cmd: string,
  pathValue = process.env.PATH,
): boolean {
  if (!pathValue) return false;

  return pathValue.split(delimiter).some((directory) => {
    const candidate = join(directory, cmd);
    try {
      accessSync(candidate, constants.X_OK);
      return statSync(candidate).isFile();
    } catch {
      return false;
    }
  });
}

export function formatElapsed(startTime: number, now = Date.now()): string {
  const elapsed = Math.max(0, Math.floor((now - startTime) / 1000));
  const hrs = Math.floor(elapsed / 3600);
  const mins = Math.floor((elapsed % 3600) / 60);
  const secs = elapsed % 60;

  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function formatAwakeStatus(startTime: number, now = Date.now()): string {
  return `[awake] idle+sleep blocked · ${formatElapsed(startTime, now)}`;
}
