/**
 * Keep the machine awake for exactly as long as the Pi agent is working.
 *
 * The inhibitor follows agent lifecycle events instead of a slash command:
 * `agent_start` acquires it, `agent_settled` releases it, and a blocking
 * extension prompt releases it while Pi waits for a human answer.
 */

import type {
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import {
  formatAwakeStatus,
  INHIBIT_COMMAND,
  isExecutableAvailable,
  SleepInhibitor,
  type Inhibitor,
  type SleepInhibitorOptions,
} from "./linux-awake.js";

const STATUS_KEY = "caffeinate";
const STATUS_TICK_MS = 1_000;

/**
 * Pi 0.84+ emits these lifecycle events, but the published peer types can lag
 * the runtime, so the names are cast once here instead of per handler.
 */
type LifecycleEvent =
  | "agent_start"
  | "agent_settled"
  | "ui_prompt_start"
  | "ui_prompt_end"
  | "session_shutdown";

type LifecycleHandler = (event: unknown, ctx: ExtensionContext) => void;

export type CaffeinateRuntime = {
  createInhibitor?: (options: SleepInhibitorOptions) => Inhibitor;
  isAvailable?: (cmd: string) => boolean;
  now?: () => number;
};

export function registerCaffeinate(
  pi: ExtensionAPI,
  runtime: CaffeinateRuntime = {},
): void {
  const now = runtime.now ?? Date.now;
  const isAvailable = runtime.isAvailable ?? isExecutableAvailable;
  const createInhibitor =
    runtime.createInhibitor ??
    ((options: SleepInhibitorOptions) => new SleepInhibitor(options));

  let context: ExtensionContext | null = null;
  let agentRunning = false;
  let promptWaiting = false;
  let heldSince: number | null = null;
  let statusTimer: ReturnType<typeof setInterval> | null = null;
  let failureReported = false;
  let available: boolean | null = null;

  const onLifecycle = pi.on as unknown as (
    event: LifecycleEvent,
    handler: LifecycleHandler,
  ) => () => void;

  const inhibitor = createInhibitor({ onError: reportFailure });

  function reportFailure(error: Error): void {
    // A failure means the holder stopped holding: drop stale status state too.
    heldSince = null;
    stopStatusTimer();
    renderStatus();

    if (failureReported || !context?.hasUI) return;
    failureReported = true;
    context.ui.notify(
      `Cannot keep the machine awake: ${error.message}`,
      "warning",
    );
  }

  function renderStatus(): void {
    if (!context) return;

    if (!inhibitor.held || heldSince === null) {
      context.ui.setStatus(STATUS_KEY, undefined);
      return;
    }

    context.ui.setStatus(
      STATUS_KEY,
      context.ui.theme.fg("success", formatAwakeStatus(heldSince, now())),
    );
  }

  function startStatusTimer(): void {
    if (statusTimer) return;
    statusTimer = setInterval(renderStatus, STATUS_TICK_MS);
    statusTimer.unref?.();
  }

  function stopStatusTimer(): void {
    if (!statusTimer) return;
    clearInterval(statusTimer);
    statusTimer = null;
  }

  function release(): void {
    inhibitor.release();
    heldSince = null;
    stopStatusTimer();
    renderStatus();
  }

  /** Hold the inhibitor while an agent run is in flight and no prompt waits. */
  function sync(): void {
    if (!agentRunning || promptWaiting) {
      if (inhibitor.held) release();
      return;
    }

    if (!inhibitor.held) {
      if (available === null) available = isAvailable(INHIBIT_COMMAND.cmd);
      if (!available) {
        reportFailure(
          new Error(`${INHIBIT_COMMAND.cmd} was not found on PATH`),
        );
        return;
      }
      if (!inhibitor.acquire()) return;
      heldSince = now();
    }

    startStatusTimer();
    renderStatus();
  }

  function track(ctx: ExtensionContext): void {
    context = ctx;
  }

  onLifecycle("agent_start", (_event, ctx) => {
    track(ctx);
    agentRunning = true;
    promptWaiting = false;
    sync();
  });

  onLifecycle("agent_settled", (_event, ctx) => {
    track(ctx);
    agentRunning = false;
    promptWaiting = false;
    sync();
  });

  onLifecycle("ui_prompt_start", (_event, ctx) => {
    track(ctx);
    promptWaiting = true;
    sync();
  });

  onLifecycle("ui_prompt_end", (_event, ctx) => {
    track(ctx);
    promptWaiting = false;
    sync();
  });

  onLifecycle("session_shutdown", () => {
    agentRunning = false;
    promptWaiting = false;
    release();
  });
}

export default function (pi: ExtensionAPI) {
  registerCaffeinate(pi);
}
