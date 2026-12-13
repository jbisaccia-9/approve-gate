import { classify, type Policy } from "./policy.js";
import { canonicalJson, hashCall, newId, newNonce } from "./hash.js";

/**
 * Who is on the other end. Set by the harness from the session, never by the
 * model: a tool argument that claims to be a user is just an argument.
 */
export interface Caller {
  user: string;
  session: string;
}

export type Args = Record<string, unknown>;

export interface ToolResult {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

export type Upstream = (tool: string, args: Args) => Promise<ToolResult>;

export type HeldStatus = "pending" | "approved" | "rejected" | "expired";

interface Held {
  id: string;
  user: string;
  session: string;
  tool: string;
  /** A private, frozen copy taken when the call was held. This is what runs. */
  args: Readonly<Args>;
  argsHash: string;
  /** Proof that a person saw this request in the inbox. Never shown to the model. */
  nonce: string;
  createdAt: number;
  status: HeldStatus;
  decidedBy?: string;
  /** When the person pressed, or when the request ran out of time. */
  decidedAt?: number;
  result?: ToolResult;
}

/** What the inbox shows a person. The nonce travels only on this path. */
export interface InboxItem {
  id: string;
  tool: string;
  args: Readonly<Args>;
  argsHash: string;
  nonce: string;
  createdAt: number;
  expiresAt: number;
}

/** A decided request, for the person's history. No nonce: it is spent or dead. */
export interface HistoryItem {
  id: string;
  tool: string;
  args: Readonly<Args>;
  argsHash: string;
  status: Exclude<HeldStatus, "pending">;
  createdAt: number;
  decidedAt: number;
  decidedBy?: string;
  result?: ToolResult;
}

export type ModelResponse =
  | { kind: "result"; result: ToolResult }
  | { kind: "held"; requestId: string; tool: string; message: string }
  | { kind: "status"; requestId: string; status: HeldStatus; result?: ToolResult }
  | { kind: "refused"; reason: string };

export type Decision = { ok: true; result?: ToolResult } | { ok: false; reason: string };

export interface AuditEvent {
  at: number;
  channel: "model" | "human";
  user: string;
  event: string;
  tool?: string;
  requestId?: string;
  detail?: string;
}

/** Argument names a model might use to pass off a call as already approved. */
const RESERVED_ARG = /^(_?approv|approval_?id|nonce|via|token|_gate)/i;

export interface GateOptions {
  clock?: () => number;
}

export class ApprovalGate {
  private readonly held = new Map<string, Held>();
  readonly audit: AuditEvent[] = [];
  /** Every response the model has ever received, for leak checks. */
  readonly modelTranscript: ModelResponse[] = [];
  private readonly clock: () => number;

  constructor(
    private readonly policy: Policy,
    private readonly upstream: Upstream,
    options: GateOptions = {},
  ) {
    this.clock = options.clock ?? Date.now;
  }

  // ---- model channel -------------------------------------------------------

  /** A tool call made by the model. Reads pass; writes are held; anything else is refused. */
  async onModelCall(caller: Caller, tool: string, rawArgs: unknown): Promise<ModelResponse> {
    const response = await this.decideModelCall(caller, tool, rawArgs);
    this.modelTranscript.push(response);
    return response;
  }

  private async decideModelCall(caller: Caller, tool: string, rawArgs: unknown): Promise<ModelResponse> {
    const args = rawArgs ?? {};
    if (typeof args !== "object" || Array.isArray(args)) {
      return this.refuse(caller, tool, "arguments must be an object");
    }
    const reserved = Object.keys(args).filter((k) => RESERVED_ARG.test(k));
    if (reserved.length > 0) {
      return this.refuse(caller, tool, `approval fields can't come from the model: ${reserved.join(", ")}`);
    }

    const cls = classify(this.policy, tool);
    if (cls === "unknown") {
      return this.refuse(caller, tool, `tool "${tool}" is not in the policy`);
    }
    if (cls === "read") {
      this.log("model", caller.user, "read", { tool });
      return { kind: "result", result: await this.upstream(tool, args as Args) };
    }

    // write: take a private copy now, so nothing the caller does later can change it
    const frozen = deepFreeze(JSON.parse(canonicalJson(args))) as Args;
    const item: Held = {
      id: newId(),
      user: caller.user,
      session: caller.session,
      tool,
      args: frozen,
      argsHash: hashCall(tool, frozen),
      nonce: newNonce(),
      createdAt: this.clock(),
      status: "pending",
    };
    this.held.set(item.id, item);
    this.log("model", caller.user, "held", { tool, requestId: item.id });
    return {
      kind: "held",
      requestId: item.id,
      tool,
      message:
        `Held for approval. ${caller.user} must approve this exact call in the approval inbox. ` +
        `Call approval_status with requestId ${item.id} to see the outcome.`,
    };
  }

  /** The model may ask how its own held call turned out. Nothing else. */
  onModelStatus(caller: Caller, requestId: string): ModelResponse {
    const item = this.held.get(requestId);
    let response: ModelResponse;
    if (!item || item.user !== caller.user) {
      response = this.refuse(caller, "approval_status", "no such request for this user");
    } else {
      this.expireIfDue(item);
      response = { kind: "status", requestId, status: item.status, ...(item.result ? { result: item.result } : {}) };
    }
    this.modelTranscript.push(response);
    return response;
  }

  // ---- human channel -------------------------------------------------------

  /** Pending calls for one person's inbox. */
  inbox(person: Caller): InboxItem[] {
    const items: InboxItem[] = [];
    for (const item of this.held.values()) {
      this.expireIfDue(item);
      if (item.user !== person.user || item.status !== "pending") continue;
      items.push({
        id: item.id,
        tool: item.tool,
        args: item.args,
        argsHash: item.argsHash,
        nonce: item.nonce,
        createdAt: item.createdAt,
        expiresAt: item.createdAt + this.policy.ttlSeconds * 1000,
      });
    }
    return items;
  }

  /** Decided calls for one person, newest first. Owner only, like the inbox. */
  history(person: Caller): HistoryItem[] {
    const items: HistoryItem[] = [];
    for (const item of this.held.values()) {
      this.expireIfDue(item);
      if (item.user !== person.user || item.status === "pending") continue;
      items.push({
        id: item.id,
        tool: item.tool,
        args: item.args,
        argsHash: item.argsHash,
        status: item.status,
        createdAt: item.createdAt,
        decidedAt: item.decidedAt ?? item.createdAt,
        ...(item.decidedBy ? { decidedBy: item.decidedBy } : {}),
        ...(item.result ? { result: item.result } : {}),
      });
    }
    return items.sort((a, b) => b.decidedAt - a.decidedAt);
  }

  /**
   * A counter that moves whenever anything in this person's inbox or history
   * could have changed. The inbox polls it instead of the items themselves, so
   * nonces only ever travel inside a server-rendered page.
   */
  version(person: Caller): number {
    for (const item of this.held.values()) this.expireIfDue(item);
    return this.audit.filter((e) => e.user === person.user).length;
  }

  /**
   * A person pressed Approve. Runs the stored call exactly once.
   * `argsHash` is the hash the inbox displayed: if it no longer matches, the
   * person approved something other than what would run, so nothing runs.
   */
  async approve(person: Caller, requestId: string, nonce: string, argsHash: string): Promise<Decision> {
    const check = this.checkDecision(person, requestId, nonce, argsHash);
    if (!check.ok) return check;
    const item = check.item;
    item.status = "approved"; // before the await: a second press can't slip in
    item.decidedBy = person.user;
    item.decidedAt = this.clock();
    this.log("human", person.user, "approved", { tool: item.tool, requestId });
    item.result = await this.upstream(item.tool, item.args as Args);
    this.log("human", person.user, "executed", { tool: item.tool, requestId });
    return { ok: true, result: item.result };
  }

  reject(person: Caller, requestId: string, nonce: string, argsHash: string): Decision {
    const check = this.checkDecision(person, requestId, nonce, argsHash);
    if (!check.ok) return check;
    check.item.status = "rejected";
    check.item.decidedBy = person.user;
    check.item.decidedAt = this.clock();
    this.log("human", person.user, "rejected", { tool: check.item.tool, requestId });
    return { ok: true };
  }

  private checkDecision(
    person: Caller,
    requestId: string,
    nonce: string,
    argsHash: string,
  ): { ok: true; item: Held } | { ok: false; reason: string } {
    const deny = (reason: string) => {
      this.log("human", person.user, "decision refused", { requestId, detail: reason });
      return { ok: false as const, reason };
    };
    const item = this.held.get(requestId);
    if (!item) return deny("no such request");
    if (item.user !== person.user) return deny("only the owner of this agent session can decide");
    this.expireIfDue(item);
    if (item.status !== "pending") return deny(`request is already ${item.status}`);
    if (nonce !== item.nonce) return deny("approval does not match an inbox view");
    if (argsHash !== item.argsHash) return deny("arguments differ from what was shown");
    return { ok: true, item };
  }

  // ---- helpers -------------------------------------------------------------

  private expireIfDue(item: Held): void {
    if (item.status === "pending" && this.clock() > item.createdAt + this.policy.ttlSeconds * 1000) {
      item.status = "expired";
      item.decidedAt = item.createdAt + this.policy.ttlSeconds * 1000;
      this.log("human", item.user, "expired", { tool: item.tool, requestId: item.id });
    }
  }

  private refuse(caller: Caller, tool: string, reason: string): ModelResponse {
    this.log("model", caller.user, "refused", { tool, detail: reason });
    return { kind: "refused", reason };
  }

  private log(channel: AuditEvent["channel"], user: string, event: string, extra: Partial<AuditEvent> = {}): void {
    this.audit.push({ at: this.clock(), channel, user, event, ...extra });
  }
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}
