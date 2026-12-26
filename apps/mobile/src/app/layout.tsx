import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { STATIC_CSP } from '@/lib/config';
import './globals.css';

export const metadata: Metadata = {
  title: 'Qalart',
  description: 'Smart queue management, optional catalog ordering, and calm turn alerts.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#FAF7F0',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <head>
        <meta httpEquiv="Content-Security-Policy" content={STATIC_CSP} />
      </head>
      <body>{children}</body>
    </html>
  );
}
