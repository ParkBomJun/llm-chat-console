import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans_KR } from "next/font/google";
import "./globals.css";

const plexSansKr = IBM_Plex_Sans_KR({
  weight: ["400", "500", "600", "700"],
  preload: false,
  variable: "--font-sans-ui",
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  weight: ["400", "500", "600"],
  subsets: ["latin"],
  variable: "--font-mono-ui",
  display: "swap",
});

export const metadata: Metadata = {
  title: "다중 LLM 라우팅 콘솔 | 가상 계측 워크벤치",
  description:
    "여러 가상 LLM 모델을 선택해 스트리밍 응답, 도구 승인, 요청별 토큰·비용·지연 측정값을 점검하는 프론트엔드 콘솔",
};

const THEME_INIT_SCRIPT = `
(function () {
  try {
    var saved = localStorage.getItem("console-theme-pref");
    var pref = (saved === "light" || saved === "dark" || saved === "system") ? saved : "system";
    var sysDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    var resolved = pref === "system" ? (sysDark ? "dark" : "light") : pref;
    document.documentElement.setAttribute("data-theme", resolved);
  } catch (e) {
    document.documentElement.setAttribute("data-theme", "light");
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      suppressHydrationWarning
      className={`${plexSansKr.variable} ${plexMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="h-full min-h-dvh">{children}</body>
    </html>
  );
}
