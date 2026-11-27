"use client";

import { useCallback, useMemo, useState } from "react";
import {
  createAnthropicAdapter,
  createGeminiAdapter,
  createMockAdapter,
  getAvailableModels,
  getModelById,
} from "@/core";
import type { MockAdapterOptions, ProviderAdapter } from "@/core";

type AdapterFactory = (mock: MockAdapterOptions) => ProviderAdapter;

/**
 * 제공자 키와 시스템 프롬프트를 메모리(React 상태)로만 들고 있는다.
 * localStorage 같은 저장소에 쓰지 않으며, 새로 고치면 사라진다.
 */
export function useProviderAccess() {
  const [keys, setKeys] = useState<Readonly<Record<string, string>>>({});
  const [system, setSystem] = useState("");

  /** 키를 넣는다. null이나 빈 문자열이면 지운다. */
  const setProviderKey = useCallback((provider: string, key: string | null) => {
    const trimmed = key?.trim() ?? "";
    setKeys((prev) => {
      const next = { ...prev };
      if (trimmed) next[provider] = trimmed;
      else delete next[provider];
      return next;
    });
  }, []);

  /** 이 값을 넣으면 그 제공자의 키가 달라지는지(지워지는 경우 포함) */
  const wouldChangeKey = useCallback(
    (provider: string, key: string | null) =>
      (keys[provider] ?? "") !== (key?.trim() ?? ""),
    [keys]
  );

  const providersWithKey = useMemo(() => Object.keys(keys), [keys]);
  const availableModels = useMemo(
    () => getAvailableModels(providersWithKey),
    [providersWithKey]
  );

  const isModelAvailable = useCallback(
    (modelId: string) => availableModels.some((m) => m.id === modelId),
    [availableModels]
  );

  /** 이 모델로 요청을 보낼 어댑터 생성 함수. 키가 없어 쓸 수 없으면 null. */
  const adapterFactoryFor = useCallback(
    (modelId: string): AdapterFactory | null => {
      if (!availableModels.some((m) => m.id === modelId)) return null;
      const { provider } = getModelById(modelId);
      if (provider === "mock") return (mock) => createMockAdapter(mock);
      const apiKey = keys[provider];
      if (!apiKey) return null;
      if (provider === "anthropic") {
        return () => createAnthropicAdapter({ apiKey });
      }
      if (provider === "gemini") {
        return () => createGeminiAdapter({ apiKey });
      }
      return null;
    },
    [availableModels, keys]
  );

  return {
    providersWithKey,
    availableModels,
    isModelAvailable,
    adapterFactoryFor,
    setProviderKey,
    wouldChangeKey,
    system,
    setSystem,
  };
}
