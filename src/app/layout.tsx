import type { Metadata } from 'next';
import { Newsreader, Plus_Jakarta_Sans, Space_Grotesk, Syncopate } from 'next/font/google';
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

const syncopate = Syncopate({
  subsets: ['latin'],
  display: 'swap',
  weight: ['400', '700'],
  variable: '--font-brand',
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-display',
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
const title = 'VALORA — Explore knowledge visually';
const description =
  'A local-first, interactive knowledge graph for adaptive learning across psychology, history, science and technology.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title,
  description,
  applicationName: 'VALORA',
  openGraph: {
    type: 'website',
    siteName: 'VALORA',
    title,
    description,
    images: [
      {
        url: '/valora-logo.png',
        width: 1024,
        height: 1024,
        alt: 'VALORA V-constellation logo',
      },
    ],
  },
  twitter: {
    card: 'summary',
    title,
    description,
    images: [{ url: '/valora-logo.png', alt: 'VALORA V-constellation logo' }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${jakarta.variable} ${newsreader.variable} ${syncopate.variable} ${spaceGrotesk.variable}`}
    >
      <body className="min-h-screen bg-canvas text-ink antialiased">
        <ValoraProvider>{children}</ValoraProvider>
      </body>
    </html>
  );
}
