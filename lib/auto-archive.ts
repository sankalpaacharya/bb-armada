import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

import {
  foldCard,
  loadPullRequests,
  loadThreads,
  type ListedThread,
} from "./auto-settle";
import { hasSupervisorTitle } from "./forest";
import { decideAutoArchive, type PullRequestFacts } from "./lifecycle";
import { PULL_REQUESTS_PLUGIN_ID } from "./pull-requests";
import { worktreeArchiveContract } from "./worktree-archive-contract";

export const ARCHIVE_LOG = ".armada-archives.jsonl";

type ThreadLinks = Pick<
  ListedThread,
  | "id"
  | "parentThreadId"
  | "lifecycleOwnerThreadId"
  | "sourceThreadId"
  | "visibility"
  | "archivedAt"
>;

// bb archives children, lifecycle dependents, and hidden forks, including
// live descendants of already archived threads.
export function threadsWithLiveChildren(
  snapshot: readonly ThreadLinks[],
): Set<string> {
  const byId = new Map(snapshot.map((thread) => [thread.id, thread]));
  const pending = snapshot.filter((thread) => thread.archivedAt === null);
  const parents = new Set<string>();
  for (let index = 0; index < pending.length; index++) {
    const thread = pending[index];
    for (const id of [
      thread.parentThreadId,
      thread.lifecycleOwnerThreadId,
      thread.visibility === "hidden" ? thread.sourceThreadId : null,
    ]) {
      if (id === null || parents.has(id)) continue;
      parents.add(id);
      const parent = byId.get(id);
      if (parent && parent.archivedAt !== null) pending.push(parent);
    }
  }
  return parents;
}

type Candidate = {
  thread: ListedThread;
  idleDays: number;
};

const isWorker = (thread: ListedThread): boolean =>
  thread.parentThreadId !== null ||
  thread.lifecycleOwnerThreadId !== null ||
  thread.environmentWorkspaceDisplayKind === "managed-worktree";

export function createAutoArchive(
  bb: BbPluginApi,
  {
    readAfterDays,
    readCoordinatorIds,
    logFile,
  }: {
    readAfterDays: () => Promise<number>;
    readCoordinatorIds: () => Promise<ReadonlySet<string>>;
    logFile: string;
  },
) {
  const { threads } = bb.sdk;
  const host = bb.hosts.experimental_client({ contract: worktreeArchiveContract });
  const messageOf = (cause: unknown) =>
    cause instanceof Error ? cause.message : String(cause);

  const worktreeIsSafe = async (thread: ListedThread): Promise<boolean> => {
    const {
      environmentId,
      environmentHostId: hostId,
      environmentIsWorktree,
      environmentPath,
      environmentProviderId,
      environmentWorkspaceDisplayKind: kind,
    } = thread;
    if (environmentId === null) return true;
    if (
      kind === "other" &&
      environmentIsWorktree !== true &&
      environmentProviderId !== "git-worktree"
    )
      return true;
    if (!hostId || !environmentPath) return false;
    try {
      return await host.call(
        "mayArchiveWorktree",
        { path: environmentPath },
        { hostId },
      );
    } catch (cause) {
      bb.log.warn(`could not inspect worktree for ${thread.id}: ${messageOf(cause)}`);
      return false;
    }
  };

  const decisions = (
    thread: ListedThread,
    afterDays: number,
    coordinators: ReadonlySet<string>,
    pullRequest: PullRequestFacts,
    hasLiveChildren: boolean,
  ): number | null =>
    decideAutoArchive({
      now: Date.now(),
      afterDays,
      thread: {
        ...foldCard([thread]),
        hasLiveChildren,
        isCoordinator:
          coordinators.has(thread.id) || hasSupervisorTitle(thread.title),
      },
      pullRequest,
    });

  const snapshot = () => loadThreads(bb, { includeHidden: true });

  const preview = async (): Promise<Candidate[]> => {
    const afterDays = await readAfterDays();
    if (afterDays === 0) return [];
    const [all, coordinators] = await Promise.all([
      snapshot(),
      readCoordinatorIds(),
    ]);
    const parents = threadsWithLiveChildren(all);
    const workers = all.filter(
      (thread) =>
        thread.archivedAt === null &&
        thread.visibility === "visible" &&
        isWorker(thread) &&
        decisions(
          thread,
          afterDays,
          coordinators,
          { outcome: "absent" },
          parents.has(thread.id),
        ) !== null,
    );
    const environmentIds = new Set(
      workers.flatMap(({ environmentId }) =>
        environmentId === null ? [] : [environmentId],
      ),
    );
    const pullRequests = await loadPullRequests(bb, [...environmentIds]);
    return workers.flatMap((thread) => {
      const { environmentId } = thread;
      const idleDays = decisions(
        thread,
        afterDays,
        coordinators,
        environmentId === null
          ? { outcome: "absent" }
          : (pullRequests.get(environmentId) ?? { outcome: "unknown" }),
        false,
      );
      return idleDays === null ? [] : [{ thread, idleDays }];
    });
  };

  const run = async (): Promise<void> => {
    for (const { thread: candidate } of await preview()) {
      const { id: threadId, environmentId } = candidate;
      try {
        let pullRequest: PullRequestFacts = { outcome: "absent" };
        if (environmentId !== null) {
          await bb.sdk.plugins.callRpc({
            pluginId: PULL_REQUESTS_PLUGIN_ID,
            method: "refresh",
            input: { environmentId },
            outputSchema: z.object({ ok: z.literal(true) }),
          });
          const facts = await loadPullRequests(bb, [environmentId]);
          pullRequest = facts.get(environmentId) ?? { outcome: "unknown" };
        }
        if (!(await worktreeIsSafe(candidate))) continue;
        const [afterDays, coordinators, all] = await Promise.all([
          readAfterDays(),
          readCoordinatorIds(),
          snapshot(),
        ]);
        const thread = all.find(({ id }) => id === threadId);
        if (
          !thread ||
          thread.environmentId !== environmentId ||
          thread.environmentHostId !== candidate.environmentHostId ||
          thread.environmentPath !== candidate.environmentPath ||
          thread.environmentIsWorktree !== candidate.environmentIsWorktree ||
          thread.environmentProviderId !== candidate.environmentProviderId ||
          thread.environmentWorkspaceDisplayKind !==
            candidate.environmentWorkspaceDisplayKind ||
          thread.visibility !== "visible" ||
          thread.archivedAt !== null ||
          !isWorker(thread)
        )
          continue;
        const idleDays = decisions(
          thread,
          afterDays,
          coordinators,
          pullRequest,
          threadsWithLiveChildren(all).has(threadId),
        );
        if (idleDays === null) continue;
        const { archivedThreadIds } = await threads.archive({ threadId });
        if (!archivedThreadIds.includes(threadId)) continue;
        const entry = JSON.stringify({
          at: new Date().toISOString(),
          threadId,
          projectId: thread.projectId,
          idleDays,
        });
        bb.log.info(entry);
        await mkdir(path.dirname(logFile), { recursive: true });
        await appendFile(logFile, entry + "\n");
      } catch (cause) {
        bb.log.warn(`auto-archive failed for ${threadId}: ${messageOf(cause)}`);
      }
    }
  };

  let running: Promise<void> | null = null;
  const archive = () => {
    running ??= run().finally(() => {
      running = null;
    });
    return running;
  };
  return {
    preview: async () => {
      const eligible = [];
      for (const { thread, idleDays } of await preview()) {
        if (await worktreeIsSafe(thread)) {
          const { id: threadId, title, projectId } = thread;
          eligible.push({ threadId, projectId, title, idleDays });
        }
      }
      return eligible;
    },
    archive,
  };
}
