/** 한 번에 반영할 쓰기 묶음. 전부 반영되거나 전부 반영되지 않는다. */
export interface StoreBatch {
  put?: Readonly<Record<string, unknown>>;
  remove?: readonly string[];
}

/**
 * 저장 계층이 기대는 최소한의 키-값 저장소.
 * 값은 구조화 복제(structured clone)가 되는 JSON 모양의 값만 넣는다.
 * 브라우저에서는 IndexedDB 구현을, 테스트에서는 메모리 구현을 쓴다.
 */
export interface KeyValueStore {
  /** 저장된 모든 키와 값 */
  readAll(): Promise<Record<string, unknown>>;
  write(batch: StoreBatch): Promise<void>;
}
