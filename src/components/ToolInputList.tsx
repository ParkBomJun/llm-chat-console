"use client";

interface InputFieldRow {
  key: string;
  label: string;
  value: string;
  fullWidth?: boolean;
  mono?: boolean;
}

function formatInputValue(val: unknown): string | null {
  if (val === undefined || val === null) return null;
  if (typeof val === "string") return val.trim().length > 0 ? val : "(빈 문자열)";
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function buildInputRows(input: Record<string, unknown>): InputFieldRow[] {
  const rows: InputFieldRow[] = [];
  const handled = new Set<string>();

  const serviceId = formatInputValue(input.serviceId);
  if (serviceId !== null) {
    handled.add("serviceId");
    rows.push({
      key: "serviceId",
      label: "대상 서비스 식별자",
      value: serviceId,
      mono: true,
    });
  }

  const grace = formatInputValue(input.graceSeconds);
  if (grace !== null) {
    handled.add("graceSeconds");
    rows.push({
      key: "graceSeconds",
      label: "안전 유예 시간",
      value: `${grace}초 드레인 후 재기동`,
    });
  }

  const reason = formatInputValue(input.reason);
  if (reason !== null) {
    handled.add("reason");
    rows.push({
      key: "reason",
      label: "요청 사유",
      value: reason,
      fullWidth: true,
    });
  }

  for (const [k, rawVal] of Object.entries(input)) {
    if (handled.has(k)) continue;
    const formatted = formatInputValue(rawVal);
    if (formatted === null) continue;
    rows.push({ key: k, label: k, value: formatted, mono: true });
  }
  return rows;
}

/** 도구 호출 인자 목록 렌더링 */
export function ToolInputList({ input }: { input: Record<string, unknown> }) {
  const inputRows = buildInputRows(input);
  if (inputRows.length === 0) {
    return (
      <p className="mt-2 rounded bg-[var(--bg-panel)] px-3 py-2 text-xs text-[var(--fg-muted)]">
        전달된 세부 입력 인자가 없습니다.
      </p>
    );
  }

  return (
    <dl className="mt-2 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
      {inputRows.map((row) => (
        <div
          key={row.key}
          className={`rounded bg-[var(--bg-panel)] px-3 py-1.5 ${
            row.fullWidth ? "sm:col-span-2" : ""
          }`}
        >
          <dt className="text-[var(--fg-muted)]">{row.label}</dt>
          <dd
            className={`mt-0.5 text-[var(--fg-primary)] ${
              row.mono ? "font-mono font-semibold" : "font-medium"
            }`}
          >
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
