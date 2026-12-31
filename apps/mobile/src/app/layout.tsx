import '@fontsource-variable/cairo';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/barlow-condensed/900.css';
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
  themeColor: '#FFF9EF',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <head>
        {process.env.NODE_ENV === 'production' && (
          <meta httpEquiv="Content-Security-Policy" content={STATIC_CSP} />
        )}
      </head>
      <body>{children}</body>
    </html>
  );
}
