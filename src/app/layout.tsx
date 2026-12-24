import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Shell, ShellAccount } from "@/components/rubicon/shell";
import localFont from "next/font/local";
import "@xyflow/react/dist/style.css";
import "./globals.css";

const geistSans = localFont({
  src: "../../node_modules/next/dist/next-devtools/server/font/geist-latin.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
});

const geistMono = localFont({
  src: "../../node_modules/next/dist/next-devtools/server/font/geist-mono-latin.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: "Rubicon | Pre-Production AI Agent Security",
  description: "Hold the line before your AI agent crosses the point of no return. Crash-test AI agents before production.",
};

async function RuntimeAccount() {
  await connection();
  const url = process.env.AMPLIFY_BACKEND_URL;
  const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  return <ShellAccount settings={url && publishableKey ? { baseURL: url.replace(/\/$/, "") + "/auth", publishableKey } : null} />;
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-screen flex flex-col bg-background text-foreground font-sans">
        <Shell account={<Suspense fallback={<button disabled className="button ghost account-button">Sign In</button>}><RuntimeAccount /></Suspense>}>
          {children}
        </Shell>
      </body>
    </html>
  );
}
