import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DHANDLY — Tell it what happened. It handles the business.",
  description:
    "AI-powered, chat-first Business Operating System and Digital Khata for neighbourhood retailers, wholesalers, and distributors.",
  icons: {
    icon: "/brand/icon-tile.svg",
  },
  keywords: [
    "DHANDLY",
    "Digital Khata",
    "AI Business Assistant",
    "Neighbourhood Retail",
    "Wholesale ERP",
    "Order and Payment Management",
  ],
  openGraph: {
    title: "DHANDLY — AI Business Operating System & Digital Khata",
    description:
      "Tell it what happened. It handles the business. Manage orders, invoices, payments, inventory, and repeat customers through one intelligent assistant.",
    type: "website",
    siteName: "DHANDLY",
  },
  twitter: {
    card: "summary_large_image",
    title: "DHANDLY — AI Business Operating System",
    description: "Tell it what happened. It handles the business.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="scroll-smooth">
      <body className="font-sans antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
