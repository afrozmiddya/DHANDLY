import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DHANDLY — AI Business Operating System & Digital Khata",
  description:
    "Tell it what happened. It handles the business. Chat-first Digital Khata for neighbourhood retailers, wholesalers, and distributors.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
