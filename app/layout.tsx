
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Meu Amigo Secreto",
  description:
    "Organize seu amigo secreto com sorteio automático e envio de resultados por SMS.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
