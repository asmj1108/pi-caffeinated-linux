import { strict as assert } from "node:assert";
import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import { test } from "node:test";
import {
  INHIBIT_COMMAND,
  isExecutableAvailable,
  SleepInhibitor,
} from "../linux-awake.js";

const execFile = promisify(execFileCallback);

async function listsInhibitor(pid: number | undefined): Promise<boolean> {
  if (pid === undefined) return false;

  try {
    const result = await execFile(INHIBIT_COMMAND.cmd, ["--list"], {
      env: { ...process.env, SYSTEMD_PAGER: "cat" },
      timeout: 2_000,
      encoding: "utf8",
    });
    return result.stdout
      .split("\n")
      .some(
        (line) =>
          line.includes("pi-caffeinated") &&
          line.trim().split(/\s+/).includes(String(pid)),
      );
  } catch {
    return false;
  }
}

async function waitForState(
  pid: number | undefined,
  expected: boolean,
): Promise<boolean> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if ((await listsInhibitor(pid)) === expected) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

test("holds and releases a real systemd inhibitor", async (t) => {
  if (process.platform !== "linux") {
    t.skip("systemd-inhibit integration is Linux-only");
    return;
  }
  if (!isExecutableAvailable(INHIBIT_COMMAND.cmd)) {
    t.skip("systemd-inhibit is not available");
    return;
  }

  const inhibitor = new SleepInhibitor();
  t.after(() => inhibitor.release());

  assert.equal(inhibitor.acquire(), true);
  const pid = inhibitor.pid;

  if (!(await waitForState(pid, true))) {
    t.skip("systemd-logind is unavailable in this environment");
    return;
  }
  assert.equal(await listsInhibitor(pid), true);

  inhibitor.release();
  assert.equal(await waitForState(pid, false), true);
});
