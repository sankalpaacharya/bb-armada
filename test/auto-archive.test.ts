import { describe, expect, it } from "vitest";

import { threadsWithLiveChildren } from "../lib/auto-archive";
import { decideAutoArchive, type AutoArchiveThread } from "../lib/lifecycle";

const DAY = 86_400_000;
const now = 10 * DAY;
const updatedAt = new Date(now).toISOString();
const idleWorker: AutoArchiveThread = {
  lastActivityAt: now - 5 * DAY,
  pinned: false,
  hasPendingInteraction: false,
  hasQueuedWork: false,
  isWorking: false,
  isCoordinator: false,
  hasLiveChildren: false,
};

const facts = {
  now,
  afterDays: 5,
  thread: idleWorker,
  pullRequest: { outcome: "absent" },
} satisfies Parameters<typeof decideAutoArchive>[0];

describe("decideAutoArchive", () => {
  it("returns idle days when the worker has been quiet for the configured interval", () => {
    expect(decideAutoArchive(facts)).toBe(5);
    expect(
      decideAutoArchive({
        ...facts,
        thread: { ...idleWorker, lastActivityAt: now - 6.5 * DAY },
      }),
    ).toBe(6.5);
  });

  it("keeps a worker with activity inside the interval", () => {
    expect(
      decideAutoArchive({
        ...facts,
        thread: { ...idleWorker, lastActivityAt: now - 5 * DAY + 1 },
      }),
    ).toBeNull();
  });

  it("keeps idle workers when archiving is disabled", () => {
    expect(decideAutoArchive({ ...facts, afterDays: 0 })).toBeNull();
  });

  it.each([
    ["a pinned thread", { pinned: true }],
    ["a thread with a pending interaction", { hasPendingInteraction: true }],
    ["a thread with queued work", { hasQueuedWork: true }],
    ["a working thread", { isWorking: true }],
    ["a coordinator", { isCoordinator: true }],
    ["a thread with live children", { hasLiveChildren: true }],
  ] satisfies [string, Partial<AutoArchiveThread>][])(
    "keeps %s",
    (_, flags) => {
      expect(
        decideAutoArchive({ ...facts, thread: { ...idleWorker, ...flags } }),
      ).toBeNull();
    },
  );

  it.each(["open", "draft"] as const)("keeps a worker with a %s PR", (state) => {
    expect(
      decideAutoArchive({
        ...facts,
        pullRequest: { outcome: "available", state, updatedAt },
      }),
    ).toBeNull();
  });

  it("keeps a worker when the PR lookup fails", () => {
    expect(
      decideAutoArchive({ ...facts, pullRequest: { outcome: "unknown" } }),
    ).toBeNull();
  });

  it.each(["closed", "merged"] as const)("allows a %s PR", (state) => {
    expect(
      decideAutoArchive({
        ...facts,
        pullRequest: { outcome: "available", state, updatedAt },
      }),
    ).toBe(5);
  });
});

describe("archive cascade", () => {
  type Thread = Parameters<typeof threadsWithLiveChildren>[0][number];

  const thread = (id: string, fields: Partial<Thread> = {}): Thread => ({
    id,
    parentThreadId: null,
    lifecycleOwnerThreadId: null,
    sourceThreadId: null,
    visibility: "visible",
    archivedAt: null,
    ...fields,
  });

  it("protects ancestors across archived children, hidden forks and lifecycle owners", () => {
    expect(
      threadsWithLiveChildren([
        thread("worker"),
        thread("archived-child", { parentThreadId: "worker", archivedAt: 1 }),
        thread("hidden-fork", {
          sourceThreadId: "archived-child",
          visibility: "hidden",
          archivedAt: 2,
        }),
        thread("live-dependent", { lifecycleOwnerThreadId: "hidden-fork" }),
      ]),
    ).toEqual(new Set(["worker", "archived-child", "hidden-fork"]));
  });

  it("allows archived leaves and visible forks with no parent", () => {
    expect(
      threadsWithLiveChildren([
        thread("worker"),
        thread("archived-child", { parentThreadId: "worker", archivedAt: 1 }),
        thread("visible-fork", { sourceThreadId: "worker" }),
      ]),
    ).toEqual(new Set());
  });
});
