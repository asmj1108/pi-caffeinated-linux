import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  formatAwakeStatus,
  formatElapsed,
  INHIBIT_COMMAND,
  isExecutableAvailable,
  SleepInhibitor,
  type InhibitCommand,
} from "../linux-awake.js";

/** `cat` reads stdin until EOF, like the real blocker in INHIBIT_COMMAND. */
const STDIN_HOLD: InhibitCommand = { cmd: "cat", args: [] };

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForExit(pid: number): Promise<boolean> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      process.kill(pid, 0);
    } catch {
      return true;
    }
    await delay(10);
  }
  return false;
}

test("inhibits idle and sleep with a blocking stdin hold", () => {
  assert.equal(INHIBIT_COMMAND.cmd, "systemd-inhibit");
  assert.ok(INHIBIT_COMMAND.args.includes("--what=idle:sleep"));
  assert.ok(INHIBIT_COMMAND.args.includes("--mode=block"));
  assert.ok(INHIBIT_COMMAND.args.includes("--who=pi-caffeinated"));
  assert.equal(INHIBIT_COMMAND.args.at(-1), "cat");
});

test("holds until release and exits on stdin EOF", async () => {
  const inhibitor = new SleepInhibitor({ command: STDIN_HOLD });
  assert.equal(inhibitor.held, false);

  assert.equal(inhibitor.acquire(), true);
  assert.equal(inhibitor.held, true);
  const pid = inhibitor.pid;
  assert.ok(pid);

  inhibitor.release();
  assert.equal(inhibitor.held, false);
  assert.equal(await waitForExit(pid), true, "blocker should exit on EOF");
});

test("acquire is idempotent", async () => {
  const inhibitor = new SleepInhibitor({ command: STDIN_HOLD });
  inhibitor.acquire();
  const pid = inhibitor.pid;
  inhibitor.acquire();

  assert.equal(inhibitor.pid, pid, "second acquire must not spawn again");

  inhibitor.release();
  assert.ok(pid);
  assert.equal(await waitForExit(pid), true);
});

test("release without a hold is a no-op", () => {
  const inhibitor = new SleepInhibitor({ command: STDIN_HOLD });
  inhibitor.release();
  assert.equal(inhibitor.held, false);
});

test("reports a synchronous spawn failure", () => {
  const errors: Error[] = [];
  const inhibitor = new SleepInhibitor({
    command: STDIN_HOLD,
    spawnProcess: () => {
      throw new Error("spawn exploded");
    },
    onError: (error) => errors.push(error),
  });

  assert.equal(inhibitor.acquire(), false);
  assert.equal(inhibitor.held, false);
  assert.deepEqual(
    errors.map((error) => error.message),
    ["spawn exploded"],
  );
});

test("reports a missing binary and stops holding", async () => {
  const errors: Error[] = [];
  const inhibitor = new SleepInhibitor({
    command: { cmd: "/nonexistent/blocker-for-test", args: [] },
    onError: (error) => errors.push(error),
  });

  assert.equal(inhibitor.acquire(), true);
  await delay(200);

  assert.equal(inhibitor.held, false);
  assert.equal(errors.length, 1);
  assert.match(errors[0]!.message, /ENOENT/);
});

test("reports an unexpected exit while still needed", async () => {
  const errors: Error[] = [];
  const inhibitor = new SleepInhibitor({
    command: { cmd: "sh", args: ["-c", "exit 3"] },
    onError: (error) => errors.push(error),
  });

  assert.equal(inhibitor.acquire(), true);
  await delay(200);

  assert.equal(inhibitor.held, false);
  assert.equal(errors.length, 1);
  assert.match(errors[0]!.message, /exited \(code 3\)/);
});

test("a requested release is not an error", async () => {
  const errors: Error[] = [];
  const inhibitor = new SleepInhibitor({
    command: STDIN_HOLD,
    onError: (error) => errors.push(error),
  });

  inhibitor.acquire();
  inhibitor.release();
  await delay(100);

  assert.deepEqual(errors, []);
});

test("checks Linux PATH entries", () => {
  assert.equal(isExecutableAvailable("sh"), true);
  assert.equal(isExecutableAvailable("definitely-not-a-real-command"), false);
  assert.equal(isExecutableAvailable("sh", ""), false);
});

test("formats elapsed time and the footer status", () => {
  const start = 1_000_000;
  assert.equal(formatElapsed(start, start + 5_000), "5s");
  assert.equal(formatElapsed(start, start + 65_000), "1m 5s");
  assert.equal(formatElapsed(start, start + 3_725_000), "1h 2m 5s");
  assert.equal(formatElapsed(start, start - 5_000), "0s");
  assert.equal(
    formatAwakeStatus(start, start + 65_000),
    "[awake] idle+sleep blocked · 1m 5s",
  );
});
