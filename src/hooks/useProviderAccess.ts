"use client";

import { useCallback, useMemo, useState } from "react";
import { createMockAdapter, getAvailableModels, getModelById } from "@/core";
import type { MockAdapterOptions, ProviderAdapter } from "@/core";
import { realAdapterFactory } from "@/core/real";
import { isDemoMode } from "./demoMode";

type AdapterFactory = (mock: MockAdapterOptions) => ProviderAdapter;

/**
 * 제공자 키와 시스템 프롬프트를 메모리(React 상태)로 들고 있는다.
 * 이 훅은 어떤 저장소에도 쓰지 않는다. 새로 고친 뒤에도 키를 쓰게 하는 것은
 * 사용자가 고른 방식에 따라 useKeyMemory가 한다(기본은 기억하지 않음).
 *
 * 데모 빌드에서는 키를 받지 않는다. 키를 넣으려 해도 상태에 들어가지 않으므로
 * 실제 모델이 목록에 나오지 않고, 실제 제공자의 어댑터도 만들어지지 않는다.
 */
export function useProviderAccess() {
  const isDemo = isDemoMode();
  const [keys, setKeys] = useState<Readonly<Record<string, string>>>({});
  const [system, setSystem] = useState("");

  /** 키를 넣는다. null이나 빈 문자열이면 지운다. 데모 빌드에서는 아무 일도 하지 않는다. */
  const setProviderKey = useCallback(
    (provider: string, key: string | null) => {
      if (isDemo) return;
      const trimmed = key?.trim() ?? "";
      setKeys((prev) => {
        const next = { ...prev };
        if (trimmed) next[provider] = trimmed;
        else delete next[provider];
        return next;
      });
    },
    [isDemo]
  );

  /** 이 값을 넣으면 그 제공자의 키가 달라지는지(지워지는 경우 포함) */
  const wouldChangeKey = useCallback(
    (provider: string, key: string | null) =>
      !isDemo && (keys[provider] ?? "") !== (key?.trim() ?? ""),
    [isDemo, keys]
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
      // 데모 빌드에서는 키가 있더라도 실제 제공자의 어댑터를 만들지 않는다.
      if (isDemo || !apiKey) return null;
      const create = realAdapterFactory(provider);
      return create ? () => create(apiKey) : null;
    },
    [availableModels, isDemo, keys]
  );

  return {
    isDemo,
    /** 제공자 ID별 키. 키 기억(useKeyMemory)만 쓴다. 화면에 넘기지 않는다. */
    keys,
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
