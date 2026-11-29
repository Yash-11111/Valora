import type { Metadata } from 'next';
import { Newsreader, Plus_Jakarta_Sans } from 'next/font/google';
import { ValoraProvider } from '@/lib/store/valora-context';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-jakarta',
});

const newsreader = Newsreader({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-newsreader',
});

export const metadata: Metadata = {
  title: 'VALORA — Explore knowledge visually',
  description:
    'A local-first, interactive knowledge graph for adaptive learning across psychology, history, science and technology.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${jakarta.variable} ${newsreader.variable}`}>
      <body className="min-h-screen bg-canvas text-ink antialiased">
        <ValoraProvider>{children}</ValoraProvider>
      </body>
    </html>
  );
}
