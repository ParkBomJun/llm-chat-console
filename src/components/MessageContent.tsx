"use client";

import { useState } from "react";
import { IconCheck, IconCopy, IconTerminal } from "./Icons";

interface MessageContentProps {
  content: string;
  isStreaming?: boolean;
}

interface ContentSegment {
  type: "prose" | "code";
  language?: string;
  body: string;
}

function splitMarkdownSegments(raw: string): ContentSegment[] {
  const segments: ContentSegment[] = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)(?:```|$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = fenceRegex.exec(raw);

  while (match !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: "prose",
        body: raw.slice(lastIndex, match.index),
      });
    }
    segments.push({
      type: "code",
      language: match[1] || "text",
      body: match[2].replace(/\n$/, ""),
    });
    lastIndex = match.index + match[0].length;
    match = fenceRegex.exec(raw);
  }

  if (lastIndex < raw.length) {
    segments.push({
      type: "prose",
      body: raw.slice(lastIndex),
    });
  }

  return segments;
}

function InlineFormattedLine({ text }: { text: string }) {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return (
    <>
      {tokens.map((tok, idx) => {
        if (tok.startsWith("`") && tok.endsWith("`") && tok.length >= 2) {
          return (
            <code
              key={idx}
              className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[0.85em] text-[var(--fg-primary)]"
            >
              {tok.slice(1, -1)}
            </code>
          );
        }
        if (tok.startsWith("**") && tok.endsWith("**") && tok.length >= 4) {
          return (
            <strong key={idx} className="font-semibold text-[var(--fg-primary)]">
              {tok.slice(2, -2)}
            </strong>
          );
        }
        return <span key={idx}>{tok}</span>;
      })}
    </>
  );
}

function CodeBlockView({
  language,
  code,
  showCursor,
}: {
  language: string;
  code: string;
  showCursor?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="my-2 max-w-full overflow-hidden rounded-md border border-[var(--border-strong)] bg-[var(--bg-code)] text-[var(--fg-code)]">
      <div className="flex items-center justify-between gap-2 border-b border-[#343a37] bg-[var(--bg-code-header)] px-3 py-1.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-mono uppercase tracking-wider text-[#c5c1b8]">
          <IconTerminal className="h-3.5 w-3.5 shrink-0" />
          {language}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? "코드 복사 완료" : "코드 블록 복사"}
          className="inline-flex items-center gap-1 rounded-[4px] border border-[#49514d] bg-[#2c3330] px-2 py-0.5 text-xs text-[#ece8df] hover:bg-[#38403d] cursor-pointer"
        >
          {copied ? (
            <>
              <IconCheck className="h-3.5 w-3.5 shrink-0" />
              <span>복사됨</span>
            </>
          ) : (
            <>
              <IconCopy className="h-3.5 w-3.5 shrink-0" />
              <span>코드 복사</span>
            </>
          )}
        </button>
      </div>
      <pre className="max-w-full overflow-x-auto p-2.5 font-mono text-xs leading-relaxed">
        <code>
          {code}
          {showCursor ? (
            <span
              aria-label="응답 스트리밍 중"
              className="ml-0.5 inline-block h-3.5 w-2 translate-y-0.5 bg-[var(--accent-primary)] animate-pulse"
            />
          ) : null}
        </code>
      </pre>
    </div>
  );
}

export function MessageContent({ content, isStreaming }: MessageContentProps) {
  const segments = splitMarkdownSegments(content);

  return (
    <div className="space-y-2 text-sm leading-relaxed break-words">
      {segments.map((seg, idx) => {
        const isLastSegment = idx === segments.length - 1;
        if (seg.type === "code") {
          return (
            <CodeBlockView
              key={idx}
              language={seg.language ?? "text"}
              code={seg.body}
              showCursor={Boolean(isStreaming && isLastSegment)}
            />
          );
        }
        const paragraphs = seg.body
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .filter((p) => p.length > 0);

        return paragraphs.map((para, pIdx) => {
          const isLastPara = isLastSegment && pIdx === paragraphs.length - 1;
          return (
            <p key={`${idx}-${pIdx}`} className="whitespace-pre-wrap">
              <InlineFormattedLine text={para} />
              {isStreaming && isLastPara ? (
                <span
                  aria-label="응답 스트리밍 중"
                  className="ml-0.5 inline-block h-4 w-2 translate-y-0.5 bg-[var(--accent-primary)] animate-pulse"
                />
              ) : null}
            </p>
          );
        });
      })}
    </div>
  );
}
