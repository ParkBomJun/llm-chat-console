import Link from "next/link";

/**
 * 자체 404 페이지.
 * CSP의 'unsafe-hashes' 예외가 필요 없도록 인라인 style 속성을 전혀 쓰지 않고 클래스만으로 구성한다.
 */
export default function NotFound() {
  return (
    <main
      aria-label="페이지를 찾을 수 없음"
      className="flex min-h-dvh w-full items-center justify-center bg-[var(--bg-canvas)] p-4 text-[var(--fg-primary)]"
    >
      <section className="w-full max-w-md rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] p-6">
        <p className="font-mono text-xs font-semibold text-[var(--accent-primary)]">
          404
        </p>
        <h1 className="mt-2 text-base font-bold text-[var(--fg-primary)]">
          요청하신 페이지를 찾을 수 없습니다
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-[var(--fg-secondary)]">
          주소가 바뀌었거나 존재하지 않는 경로입니다. 아래 버튼으로 다중 LLM 채팅
          콘솔 첫 화면으로 돌아갈 수 있습니다.
        </p>
        <div className="mt-6">
          <Link
            href="/"
            className="inline-flex items-center rounded-md bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)]"
          >
            채팅 콘솔로 돌아가기
          </Link>
        </div>
      </section>
    </main>
  );
}
