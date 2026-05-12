import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PM SaaS",
  description: "A production-style mini project management application.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
