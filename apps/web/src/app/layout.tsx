import type { Metadata } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Serene Travels Agent System",
    template: "%s | Serene Travels",
  },
  description: "Plan tours, build itineraries, price them and send quotations to clients.",
  // Internal, login-protected portal: keep it out of search engines in every environment.
  robots: { index: false, follow: false },
};

// Runs synchronously before first paint so a dark-mode visitor never sees a light flash.
// The choice ("light" | "dark") is kept in localStorage; with no choice the OS setting is used.
const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("theme");if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.setAttribute("data-theme",t)}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-page font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
