import type {
  AuditLogEntry,
  Conversation,
  KeyAuditEntry,
  TelemetryEntry,
} from "@/types/console";
import type { StoreBatch } from "./types";
import {
  isAuditLogEntry,
  isConversation,
  isKeyAuditEntry,
  isRec,
  isTelemetryEntry,
} from "./validate";

/**
 * 저장 형식의 버전. 저장된 값의 모양이 바뀌면 올린다.
 * 버전이 다른 데이터는 읽지 않고 빈 상태로 시작한다.
 */
export const STORAGE_VERSION = 1;

/** 저장소의 키. 대화는 한 건씩 따로 넣어, 바뀐 대화만 다시 쓴다. */
export const META_KEY = "meta";
export const SETTINGS_KEY = "settings";
export const TELEMETRY_KEY = "telemetry";
export const AUDIT_KEY = "audit";
/** 키 보관 감사 기록. 없으면(예전 기록) 빈 배열로 읽는다. */
export const KEY_AUDIT_KEY = "keyAudit";
const CONVERSATION_PREFIX = "conversation:";
export const conversationKey = (id: string) => `${CONVERSATION_PREFIX}${id}`;
/** 설정을 뺀, 사용자 내용이 든 키인지 */
export const isDataKey = (key: string) => key !== SETTINGS_KEY;

/** 저장하고 불러오는 대상 전체. API 키는 여기에 없다. */
export interface SessionSnapshot {
  conversations: Conversation[];
  activeConversationId: string | null;
  selectedModelId: string;
  /** 시스템 프롬프트 */
  system: string;
  telemetry: TelemetryEntry[];
  auditLogs: AuditLogEntry[];
  /** 키 기억 방식과 보관함에 한 일. 키와 암호는 들어 있지 않다. */
  keyAuditLogs: KeyAuditEntry[];
}

/** META_KEY에 넣는 값 */
interface StoredMeta {
  version: number;
  savedAt: string;
  /** 대화 목록의 순서 */
  conversationIds: string[];
  activeConversationId: string | null;
  selectedModelId: string;
  system: string;
}

export interface StoredSettings {
  version: number;
  persistenceEnabled: boolean;
}

export type DecodeResult =
  /** 저장된 내용이 없다(처음 방문했거나 전체 삭제한 뒤). */
  | { status: "empty" }
  | { status: "ok"; snapshot: SessionSnapshot }
  | { status: "version_mismatch" }
  | { status: "corrupt" };

/**
 * 스냅숏을 쓰기 묶음으로 바꾼다. previous가 있으면 달라진 부분만 담는다
 * (상태가 불변으로 갱신되므로 참조가 같으면 내용도 같다).
 * storedKeys는 지금 저장소에 있는 키로, 목록에서 빠진 대화를 지우는 데 쓴다.
 */
export function encodeSnapshot(
  next: SessionSnapshot,
  previous: SessionSnapshot | null,
  storedKeys: ReadonlySet<string>,
  savedAt: string
): StoreBatch {
  const meta: StoredMeta = {
    version: STORAGE_VERSION,
    savedAt,
    conversationIds: next.conversations.map((c) => c.id),
    activeConversationId: next.activeConversationId,
    selectedModelId: next.selectedModelId,
    system: next.system,
  };
  const put: Record<string, unknown> = { [META_KEY]: meta };
  const before = new Map(previous?.conversations.map((c) => [c.id, c]));
  for (const conversation of next.conversations) {
    if (before.get(conversation.id) !== conversation) {
      put[conversationKey(conversation.id)] = conversation;
    }
  }
  if (previous?.telemetry !== next.telemetry) put[TELEMETRY_KEY] = next.telemetry;
  if (previous?.auditLogs !== next.auditLogs) put[AUDIT_KEY] = next.auditLogs;
  if (previous?.keyAuditLogs !== next.keyAuditLogs) {
    put[KEY_AUDIT_KEY] = next.keyAuditLogs;
  }

  const keep = new Set(next.conversations.map((c) => conversationKey(c.id)));
  const remove = [...storedKeys].filter(
    (key) => key.startsWith(CONVERSATION_PREFIX) && !keep.has(key)
  );
  return { put, remove };
}

function isMeta(v: unknown): v is StoredMeta {
  return (
    isRec(v) &&
    Array.isArray(v.conversationIds) &&
    v.conversationIds.every((id) => typeof id === "string") &&
    (v.activeConversationId === null || typeof v.activeConversationId === "string") &&
    typeof v.selectedModelId === "string" &&
    typeof v.system === "string"
  );
}

/**
 * 저장소에서 읽은 값을 스냅숏으로 되돌린다. 던지지 않는다.
 * 버전이 다르면 version_mismatch, 모양이 하나라도 맞지 않으면 corrupt다.
 */
export function decodeSnapshot(entries: Readonly<Record<string, unknown>>): DecodeResult {
  try {
    const meta = entries[META_KEY];
    if (meta === undefined) {
      const hasData = Object.keys(entries).some(isDataKey);
      return hasData ? { status: "corrupt" } : { status: "empty" };
    }
    if (!isRec(meta) || typeof meta.version !== "number") return { status: "corrupt" };
    if (meta.version !== STORAGE_VERSION) return { status: "version_mismatch" };
    if (!isMeta(meta)) return { status: "corrupt" };

    const conversations = meta.conversationIds.map((id) => entries[conversationKey(id)]);
    const telemetry = entries[TELEMETRY_KEY] ?? [];
    const auditLogs = entries[AUDIT_KEY] ?? [];
    const keyAuditLogs = entries[KEY_AUDIT_KEY] ?? [];
    if (
      !conversations.every(isConversation) ||
      conversations.some((c, i) => c.id !== meta.conversationIds[i]) ||
      new Set(meta.conversationIds).size !== meta.conversationIds.length ||
      !Array.isArray(telemetry) ||
      !telemetry.every(isTelemetryEntry) ||
      !Array.isArray(auditLogs) ||
      !auditLogs.every(isAuditLogEntry) ||
      !Array.isArray(keyAuditLogs) ||
      !keyAuditLogs.every(isKeyAuditEntry)
    ) {
      return { status: "corrupt" };
    }
    const activeConversationId = conversations.some(
      (c) => c.id === meta.activeConversationId
    )
      ? meta.activeConversationId
      : (conversations[0]?.id ?? null);
    return {
      status: "ok",
      snapshot: {
        conversations,
        activeConversationId,
        selectedModelId: meta.selectedModelId,
        system: meta.system,
        telemetry,
        auditLogs,
        keyAuditLogs,
      },
    };
  } catch {
    return { status: "corrupt" };
  }
}

/** 저장 설정. 없거나 읽을 수 없으면 저장을 켠 것으로 본다. */
export function decodeSettings(entries: Readonly<Record<string, unknown>>): StoredSettings {
  const stored = entries[SETTINGS_KEY];
  const enabled =
    isRec(stored) && stored.version === STORAGE_VERSION
      ? stored.persistenceEnabled !== false
      : true;
  return { version: STORAGE_VERSION, persistenceEnabled: enabled };
}
