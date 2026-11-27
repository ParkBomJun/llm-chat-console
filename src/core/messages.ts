import type { ProviderMessage } from "./types";

/** 메시지에서 글자 조각만 이어 붙인다. 도구 호출과 결과는 건너뛴다. */
export function messageText(message: ProviderMessage): string {
  if (typeof message.content === "string") return message.content;
  return message.content
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("");
}
