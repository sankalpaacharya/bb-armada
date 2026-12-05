import { defineRpcContract } from "@get-bb/plugin-sdk";
import { z } from "zod";

export const worktreeArchiveContract = defineRpcContract({
  mayArchiveWorktree: {
    input: z.object({ path: z.string().min(1) }),
    output: z.boolean(),
    experimental_retryable: true,
  },
});
