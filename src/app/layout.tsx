import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VigilGraph | Cross-Bank Mule Network Detection (FIN06)",
  description:
    "Interactive graph anomaly detection demo for HACKDAY 2.0 (FIN06) that isolates cross-bank mule rings while protecting legitimate high-volume merchants from false positives.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased dark">
      <body className="min-h-full flex flex-col bg-slate-950 text-slate-100 font-sans">
        {children}
      </body>
    </html>
  );
}
