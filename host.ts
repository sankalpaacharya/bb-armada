import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { experimental_defineHostEntry } from "@get-bb/plugin-sdk";

import { worktreeArchiveContract } from "./lib/worktree-archive-contract";

const exec = promisify(execFile);

export async function mayArchiveWorktree(
  cwd: string,
  signal?: AbortSignal,
): Promise<boolean> {
  if (!path.isAbsolute(cwd)) return false;
  const git = async (...args: string[]) => {
    const { stdout } = await exec("git", ["--no-optional-locks", ...args], {
      cwd,
      signal,
      timeout: 5_000,
    });
    return stdout.trim();
  };
  try {
    if (await git("rev-parse", "--show-prefix")) return false;
    const status = await git(
      "status",
      "--porcelain=v1",
      "--untracked-files=normal",
      "--ignore-submodules=none",
    );
    if (status) return false;
    const unpushed = await git("rev-list", "--max-count=1", "HEAD", "--not", "--remotes");
    return unpushed === "";
  } catch {
    return false;
  }
}

export default experimental_defineHostEntry({
  contract: worktreeArchiveContract,
  handlers: {
    mayArchiveWorktree: ({ path }, { signal }) => mayArchiveWorktree(path, signal),
  },
});
