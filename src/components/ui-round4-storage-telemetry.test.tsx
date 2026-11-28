// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TelemetryEntry } from "@/types/console";
import { SettingsPanel } from "./SettingsPanel";
import { TelemetryPanel } from "./TelemetryPanel";

afterEach(() => {
  cleanup();
});

describe("4차 화면 검증: 저장 제어 및 측정 내보내기·중단 행", () => {
  it("설정 패널에서 저장 끄기 확인, 저장 불가 표시, 전체 삭제 확인, 스트리밍 중 키 경고를 처리한다", () => {
    const setPersistenceEnabled = vi.fn();
    const eraseAll = vi.fn();

    const { rerender } = render(
      <SettingsPanel
        open={true}
        onClose={() => {}}
        providersWithKey={["anthropic"]}
        onSetProviderKey={() => {}}
        isGenerating={true}
        storage={{
          status: "ready",
          persistenceEnabled: true,
          setPersistenceEnabled,
          eraseAll,
        }}
      />
    );

    expect(
      screen.getByText(/이 브라우저에만 저장됩니다\(IndexedDB\)/)
    ).toBeTruthy();
    expect(
      screen.getAllByText(/키를 바꾸거나 지우면 받고 있는 응답이 중단됩니다/)
        .length
    ).toBeGreaterThan(0);

    fireEvent.click(
      screen.getByRole("switch", { name: "브라우저 저장 켜기 및 끄기" })
    );
    expect(setPersistenceEnabled).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "저장 끄기 확인" }));
    expect(setPersistenceEnabled).toHaveBeenCalledWith(false);

    fireEvent.click(
      screen.getByRole("button", { name: "전체 삭제 후 처음 상태로" })
    );
    expect(eraseAll).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "전체 삭제 실행" }));
    expect(eraseAll).toHaveBeenCalledTimes(1);

    rerender(
      <SettingsPanel
        open={true}
        onClose={() => {}}
        providersWithKey={[]}
        onSetProviderKey={() => {}}
        storage={{
          status: "unavailable",
          persistenceEnabled: false,
          setPersistenceEnabled,
          eraseAll,
        }}
      />
    );
    const sw = screen.getByRole("switch", {
      name: "브라우저 저장 켜기 및 끄기",
    }) as HTMLButtonElement;
    expect(sw.disabled).toBe(true);
    expect(
      screen.getByText(/이 브라우저에서는 저장할 수 없습니다/)
    ).toBeTruthy();
  });

  it("측정 패널이 알 수 없는 중단 행·일부 수신 행을 구분하고 CSV 내보내기를 호출한다", () => {
    const onExportCsv = vi.fn(() => "\uFEFFh1,h2\r\n");
    const createUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:mock-csv");
    const revokeUrlSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const entries: TelemetryEntry[] = [
      {
        id: "t-ok",
        conversationId: "c-1",
        sequence: 1,
        timestamp: "10:00:00",
        modelId: "model-a",
        inputTokens: 100,
        outputTokens: 50,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cacheReused: false,
        costCu: 0.3,
        currency: "CU",
        ttftMs: 200,
        outcome: "ok",
      },
      {
        id: "t-unk",
        conversationId: "c-1",
        sequence: 2,
        timestamp: "10:01:00",
        modelId: "claude-sonnet-5-5",
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cacheReused: false,
        costCu: 0,
        currency: "USD",
        ttftMs: 0,
        outcome: "aborted",
        usageStatus: "unknown",
      },
      {
        id: "t-part",
        conversationId: "c-1",
        sequence: 3,
        timestamp: "10:02:00",
        modelId: "model-b",
        inputTokens: 300,
        outputTokens: 20,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cacheReused: false,
        costCu: 1.01,
        currency: "CU",
        ttftMs: 300,
        outcome: "aborted",
        usageStatus: "partial",
      },
    ];

    render(
      <TelemetryPanel
        entries={entries}
        activeConversationId="c-1"
        auditLogs={[]}
        mobileOpen={false}
        onCloseMobile={() => {}}
        onExportCsv={onExportCsv}
      />
    );

    expect(screen.getAllByText("중단").length).toBe(2);
    expect(screen.getAllByText("알 수 없음").length).toBeGreaterThan(0);
    expect(screen.getByText("일부만 수신")).toBeTruthy();

    const footer = screen.getByLabelText("측정 합계 요약");
    expect(within(footer).getByText(/사용량을 알 수 없는 요청/)).toBeTruthy();
    expect(within(footer).getByText(/일부만 받은 요청/)).toBeTruthy();
    expect(within(footer).getByText("250ms")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "현재 대화 CSV" }));
    expect(onExportCsv).toHaveBeenCalledWith("conversation");
    fireEvent.click(screen.getByRole("button", { name: "전체 CSV" }));
    expect(onExportCsv).toHaveBeenCalledWith("all");

    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
    clickSpy.mockRestore();
  });
});
