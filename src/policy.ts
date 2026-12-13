import { z } from "zod";

/**
 * The operator's policy. It is the only thing that decides whether a tool is a
 * read or a write. Tool names, descriptions and the upstream server's own
 * annotations (readOnlyHint and friends) are never trusted for this.
 */
export const PolicySchema = z.object({
  /** Tools that pass straight through. */
  reads: z.array(z.string()).default([]),
  /** Tools that are held until a person approves the exact arguments. */
  writes: z.array(z.string()).default([]),
  /** How long a held call stays approvable. */
  ttlSeconds: z.number().int().positive().default(900),
});

export type Policy = z.infer<typeof PolicySchema>;

export type ToolClass = "read" | "write" | "unknown";

export function parsePolicy(input: unknown): Policy {
  const policy = PolicySchema.parse(input);
  const overlap = policy.reads.filter((t) => policy.writes.includes(t));
  if (overlap.length > 0) {
    throw new Error(`policy lists tools as both read and write: ${overlap.join(", ")}`);
  }
  return policy;
}

export function classify(policy: Policy, tool: string): ToolClass {
  if (policy.writes.includes(tool)) return "write";
  if (policy.reads.includes(tool)) return "read";
  return "unknown";
}
