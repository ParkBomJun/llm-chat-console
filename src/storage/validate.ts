import type {
  AuditLogEntry,
  ChatMessage,
  Conversation,
  KeyAuditEntry,
  TelemetryEntry,
} from "@/types/console";

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string";
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const bool = (v: unknown): v is boolean => typeof v === "boolean";
const oneOf =
  (...allowed: string[]) =>
  (v: unknown): v is string =>
    str(v) && allowed.includes(v);
/** 없어도 되지만, 있으면 check를 통과해야 한다. */
const opt = (v: unknown, check: (v: unknown) => boolean) =>
  v === undefined || check(v);
const all = (v: unknown, check: (v: unknown) => boolean) =>
  Array.isArray(v) && v.every(check);

const isResolution = oneOf("auto", "approved", "rejected");
const isDecision = oneOf("approved", "rejected");

function isToolCall(v: unknown): boolean {
  return (
    isRec(v) &&
    str(v.callId) &&
    str(v.toolName) &&
    isRec(v.input) &&
    bool(v.requiresApproval) &&
    oneOf("pending", "auto", "approved", "rejected", "skipped")(v.status) &&
    opt(v.result, (r) => isRec(r) && str(r.content) && bool(r.isError)) &&
    opt(v.skipReason, oneOf("limit", "aborted", "expired")) &&
    opt(v.decidedAt, str)
  );
}

function isApprovalCard(v: unknown): boolean {
  return (
    isRec(v) &&
    str(v.id) &&
    str(v.toolName) &&
    isRec(v.input) &&
    oneOf("pending", "approved", "rejected")(v.decision) &&
    opt(v.callId, str) &&
    opt(v.decidedAt, str)
  );
}

/** 어댑터 계약의 assistant 메시지. opaque의 data는 들여다보지 않는다. */
function isProviderMessage(v: unknown): boolean {
  if (!isRec(v) || v.role !== "assistant") return false;
  if (str(v.content)) return true;
  return all(v.content, (part) => {
    if (!isRec(part)) return false;
    if (part.type === "text") return str(part.text);
    if (part.type === "opaque") return str(part.provider) && "data" in part;
    if (part.type === "tool_call") {
      const call = part.call;
      return isRec(call) && str(call.id) && str(call.name) && isRec(call.input);
    }
    return false;
  });
}

function isErrorData(v: unknown): boolean {
  return (
    isRec(v) &&
    str(v.code) &&
    str(v.title) &&
    str(v.detail) &&
    str(v.retryPrompt) &&
    str(v.errorCode) &&
    opt(v.providerCode, str) &&
    bool(v.retryable) &&
    opt(v.retried, bool)
  );
}

export function isChatMessage(v: unknown): v is ChatMessage {
  return (
    isRec(v) &&
    str(v.id) &&
    oneOf("user", "assistant", "audit_notice")(v.role) &&
    str(v.content) &&
    str(v.timestamp) &&
    opt(v.modelId, str) &&
    opt(v.isWaitingFirstToken, bool) &&
    opt(v.isStreaming, bool) &&
    opt(v.localOnly, bool) &&
    opt(v.turnId, str) &&
    opt(v.requestIndex, num) &&
    opt(v.requestSystem, str) &&
    opt(v.interruptedBy, oneOf("user", "key_change", "reload")) &&
    opt(v.keyRequired, (k) => isRec(k) && str(k.provider)) &&
    opt(v.toolApproval, isApprovalCard) &&
    opt(v.toolCalls, (calls) => all(calls, isToolCall)) &&
    opt(v.providerMessage, isProviderMessage) &&
    opt(v.fakeError, isErrorData) &&
    opt(
      v.loopStop,
      (l) => isRec(l) && l.reason === "limit" && num(l.requestCount) && num(l.maxRequests)
    ) &&
    opt(
      v.auditResult,
      (a) => isRec(a) && str(a.toolName) && isDecision(a.decision) && isResolution(a.resolution)
    )
  );
}

export function isConversation(v: unknown): v is Conversation {
  return (
    isRec(v) &&
    str(v.id) &&
    str(v.title) &&
    str(v.summaryTag) &&
    str(v.updatedAt) &&
    str(v.selectedModelId) &&
    all(v.messages, isChatMessage)
  );
}

export function isTelemetryEntry(v: unknown): v is TelemetryEntry {
  return (
    isRec(v) &&
    str(v.id) &&
    str(v.conversationId) &&
    str(v.timestamp) &&
    str(v.modelId) &&
    str(v.currency) &&
    bool(v.cacheReused) &&
    oneOf("ok", "error", "aborted")(v.outcome) &&
    opt(v.usageStatus, oneOf("unknown", "partial")) &&
    opt(v.recordedAt, str) &&
    [
      v.sequence,
      v.inputTokens,
      v.outputTokens,
      v.cacheReadTokens,
      v.cacheWriteTokens,
      v.costCu,
      v.ttftMs,
    ].every(num)
  );
}

export function isAuditLogEntry(v: unknown): v is AuditLogEntry {
  return (
    isRec(v) &&
    [
      v.id,
      v.timestamp,
      v.conversationId,
      v.conversationTitle,
      v.modelId,
      v.toolName,
      v.target,
      v.note,
    ].every(str) &&
    isDecision(v.decision) &&
    isResolution(v.resolution)
  );
}

const isKeyMode = oneOf("none", "session", "vault");

export function isKeyAuditEntry(v: unknown): v is KeyAuditEntry {
  return (
    isRec(v) &&
    str(v.id) &&
    str(v.timestamp) &&
    oneOf(
      "mode_change",
      "vault_create",
      "unlock",
      "unlock_failed",
      "lock",
      "passphrase_change",
      "erase"
    )(v.action) &&
    opt(v.fromMode, isKeyMode) &&
    opt(v.toMode, isKeyMode)
  );
}

export { isRec };
