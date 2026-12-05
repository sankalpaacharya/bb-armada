import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { mayArchiveWorktree } from "../host";

describe("worktree archive protection", () => {
  let directory: string;
  let checkout: string;
  let worktree: string;

  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      "git",
      [
        "-c", "user.name=Armada",
        "-c", "user.email=armada@example.test",
        "-c", "commit.gpgSign=false",
        ...args,
      ],
      { cwd, stdio: "pipe" },
    );

  beforeEach(() => {
    directory = mkdtempSync(path.join(os.tmpdir(), "armada-worktree-"));
    checkout = path.join(directory, "checkout");
    worktree = path.join(directory, "worker");
    const remote = path.join(directory, "remote.git");
    git(directory, "init", "--bare", remote);
    git(directory, "init", "-b", "main", checkout);
    writeFileSync(path.join(checkout, "tracked.txt"), "published\n");
    git(checkout, "add", "tracked.txt");
    git(checkout, "commit", "-m", "Initial commit");
    git(checkout, "remote", "add", "origin", remote);
    git(checkout, "push", "-u", "origin", "main");
    git(checkout, "worktree", "add", "-b", "worker", worktree, "main");
  });

  afterEach(() => rmSync(directory, { recursive: true, force: true }));

  it("allows a clean worktree whose HEAD is on a remote branch", async () => {
    expect(await mayArchiveWorktree(worktree)).toBe(true);
  });

  it("protects unstaged and staged changes", async () => {
    writeFileSync(path.join(worktree, "tracked.txt"), "local edit\n");
    expect(await mayArchiveWorktree(worktree)).toBe(false);
    git(worktree, "add", "tracked.txt");
    expect(await mayArchiveWorktree(worktree)).toBe(false);
  });

  it("protects untracked files", async () => {
    writeFileSync(path.join(worktree, "untracked.txt"), "local work\n");
    expect(await mayArchiveWorktree(worktree)).toBe(false);
  });

  it("protects unpushed commits until any remote branch contains them", async () => {
    git(worktree, "branch", "--set-upstream-to", "origin/main");
    git(worktree, "commit", "--allow-empty", "-m", "Worker commit");
    expect(await mayArchiveWorktree(worktree)).toBe(false);
    git(worktree, "push", "origin", "HEAD:refs/heads/published-worker");
    expect(await mayArchiveWorktree(worktree)).toBe(true);
  });

  it("protects a clean worktree with no remote references", async () => {
    git(checkout, "remote", "remove", "origin");
    expect(await mayArchiveWorktree(worktree)).toBe(false);
  });

  it("protects missing paths and directories that are not Git worktree roots", async () => {
    const nested = path.join(worktree, "nested");
    mkdirSync(nested);
    for (const cwd of [path.join(directory, "missing"), directory, nested])
      expect(await mayArchiveWorktree(cwd)).toBe(false);
  });
});
