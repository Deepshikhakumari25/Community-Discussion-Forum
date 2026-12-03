import type { Metadata } from 'next';
import './globals.css';
import { SiteHeader } from '@/components/site-header';
import { PwaRegistration } from '@/components/pwa-registration';

export const metadata: Metadata = {
  title: 'Gather — Community Forum',
  description: 'Thoughtful conversations, shared knowledge, and a community that helps you grow.',
  manifest: '/manifest.webmanifest',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <SiteHeader />
        <PwaRegistration />
        {children}
      </body>
    </html>
  );
}
