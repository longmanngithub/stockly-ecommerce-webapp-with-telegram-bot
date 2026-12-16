import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { TelegramWebAppBootstrap } from "@/components/TelegramWebAppBootstrap";
import "./globals.css";

export const metadata: Metadata = {
  title: "Stockly — Retail Inventory & Order Command Center",
  description:
    "Enterprise inventory control, order orchestration, sales analytics, and Telegram operations platform.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f5" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

const themeInitScript = `
(function(){
  try {
    var mode = localStorage.getItem('stockly-theme');
    if (mode === 'light' || mode === 'dark') {
      document.documentElement.setAttribute('data-theme', mode);
      document.documentElement.style.colorScheme = mode;
    } else {
      document.documentElement.removeAttribute('data-theme');
      document.documentElement.style.colorScheme = 'light dark';
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Doto:wght@500;700&family=Newsreader:opsz,wght@6..72,400;6..72,500&family=Space+Grotesk:wght@400;500;700&family=Space+Mono:wght@400;700&display=swap"
        />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body
        style={
          {
            "--font-doto": "'Doto', 'Space Mono', monospace",
            "--font-serif": "'Newsreader', Georgia, serif",
            "--font-grotesk": "'Space Grotesk', system-ui, -apple-system, sans-serif",
            "--font-mono": "'Space Mono', ui-monospace, SFMono-Regular, monospace",
          } as React.CSSProperties
        }
        className="antialiased"
      >
        <TelegramWebAppBootstrap />
        <Script
          src="https://telegram.org/js/telegram-web-app.js"
          strategy="afterInteractive"
        />
        {children}
      </body>
    </html>
  );
}
