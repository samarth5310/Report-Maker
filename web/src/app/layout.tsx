import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'VTU Report Studio — LaTeX College Project Report Builder',
  description:
    'Create structured VTU & BGMIT college project reports with live validation, auto-numbered figures, and XeLaTeX PDF rendering.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
