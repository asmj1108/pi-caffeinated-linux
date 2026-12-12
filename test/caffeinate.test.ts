import { strict as assert } from "node:assert";
import { test } from "node:test";
import type {
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { registerCaffeinate } from "../caffeinate.js";
import type { Inhibitor } from "../linux-awake.js";

type EventHandler = (event: unknown, ctx: ExtensionContext) => unknown;

function createFakePi() {
  const handlers = new Map<string, EventHandler[]>();

  const pi = {
    on(event: string, handler: EventHandler) {
      const registered = handlers.get(event) ?? [];
      registered.push(handler);
      handlers.set(event, registered);
      return () => undefined;
    },
  } as unknown as ExtensionAPI;

  function emit(event: string, ctx: ExtensionContext): void {
    const registered = handlers.get(event) ?? [];
    assert.ok(registered.length > 0, `no handler registered for ${event}`);
    for (const handler of registered) void handler({ type: event }, ctx);
  }

  return { pi, emit };
}

function createFakeContext() {
  const statuses: (string | undefined)[] = [];
  const notifications: string[] = [];

  const ctx = {
    hasUI: true,
    ui: {
      theme: { fg: (_color: string, text: string) => text },
      setStatus: (_key: string, text: string | undefined) => {
        statuses.push(text);
      },
      notify: (message: string) => {
        notifications.push(message);
      },
    },
  } as unknown as ExtensionContext;

  return { ctx, statuses, notifications };
}

function createFakeInhibitor(options: { acquires?: boolean } = {}) {
  const succeeds = options.acquires ?? true;
  const calls = { acquire: 0, release: 0 };
  let held = false;

  const inhibitor: Inhibitor = {
    get held() {
      return held;
    },
    acquire() {
      calls.acquire += 1;
      if (succeeds) held = true;
      return succeeds;
    },
    release() {
      calls.release += 1;
      held = false;
    },
  };

  return { inhibitor, calls };
}

function setup(options: { acquires?: boolean; available?: boolean } = {}) {
  const { pi, emit } = createFakePi();
  const { ctx, statuses, notifications } = createFakeContext();
  const fake = createFakeInhibitor({ acquires: options.acquires });
  let reportError: ((error: Error) => void) | undefined;

  registerCaffeinate(pi, {
    createInhibitor: (inhibitorOptions) => {
      reportError = inhibitorOptions.onError;
      return fake.inhibitor;
    },
    isAvailable: () => options.available ?? true,
    now: () => 1_000_000,
  });

  return {
    emit,
    ctx,
    statuses,
    notifications,
    fail: (message: string) => reportError?.(new Error(message)),
    ...fake,
  };
}

test("holds the inhibitor while the agent runs and releases on settle", () => {
  const { emit, ctx, calls, inhibitor } = setup();

  emit("agent_start", ctx);
  assert.equal(inhibitor.held, true);
  assert.equal(calls.acquire, 1);

  emit("agent_settled", ctx);
  assert.equal(inhibitor.held, false);
  assert.equal(calls.release, 1);
});

test("does not hold anything while the agent is idle", () => {
  const { emit, ctx, calls } = setup();

  emit("ui_prompt_end", ctx);
  assert.deepEqual(calls, { acquire: 0, release: 0 });
});

test("releases while waiting on a prompt and re-acquires after the answer", () => {
  const { emit, ctx, calls, inhibitor } = setup();

  emit("agent_start", ctx);
  emit("ui_prompt_start", ctx);
  assert.equal(inhibitor.held, false, "a human answer may take a while");

  emit("ui_prompt_end", ctx);
  assert.equal(inhibitor.held, true);
  assert.equal(calls.acquire, 2);
});

test("settling while a prompt waits does not re-acquire", () => {
  const { emit, ctx, calls, inhibitor } = setup();

  emit("agent_start", ctx);
  emit("ui_prompt_start", ctx);
  emit("agent_settled", ctx);
  emit("ui_prompt_end", ctx);

  assert.equal(inhibitor.held, false);
  assert.equal(calls.acquire, 1, "the finished run must not be revived");
});

test("repeated agent starts do not spawn a second inhibitor", () => {
  const { emit, ctx, calls } = setup();

  emit("agent_start", ctx);
  emit("agent_start", ctx);

  assert.equal(calls.acquire, 1);
});

test("session shutdown releases the inhibitor", () => {
  const { emit, ctx, calls, inhibitor } = setup();

  emit("agent_start", ctx);
  assert.equal(inhibitor.held, true);

  emit("session_shutdown", ctx);
  assert.equal(inhibitor.held, false);
  assert.equal(calls.release, 1);
});

test("shows the awake status while holding and clears it afterwards", () => {
  const { emit, ctx, statuses } = setup();

  emit("agent_start", ctx);
  assert.equal(statuses.at(-1), "[awake] idle+sleep blocked · 0s");

  emit("agent_settled", ctx);
  assert.equal(statuses.at(-1), undefined);
});

test("surfaces a reported inhibitor failure only once", () => {
  const { emit, ctx, fail, notifications } = setup();

  emit("agent_start", ctx);
  fail("spawn systemd-inhibit ENOENT");
  fail("spawn systemd-inhibit ENOENT");

  assert.deepEqual(notifications, [
    "Cannot keep the machine awake: spawn systemd-inhibit ENOENT",
  ]);
});

test("clears the awake status when the inhibitor dies under us", () => {
  const { emit, ctx, statuses, fail } = setup();

  emit("agent_start", ctx);
  assert.equal(statuses.at(-1), "[awake] idle+sleep blocked · 0s");

  fail("systemd-inhibit exited (code 1)");
  assert.equal(statuses.at(-1), undefined);
});

test("notifies once when systemd-inhibit is missing", () => {
  const { emit, ctx, notifications, calls } = setup({ available: false });

  emit("agent_start", ctx);
  emit("agent_settled", ctx);
  emit("agent_start", ctx);

  assert.equal(notifications.length, 1);
  assert.match(notifications[0]!, /systemd-inhibit was not found on PATH/);
  assert.equal(calls.acquire, 0);
});
