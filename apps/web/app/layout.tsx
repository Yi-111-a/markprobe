import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MarkProbe — Inspect the evidence",
  description: "Open-source AI watermark and content provenance inspector."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
