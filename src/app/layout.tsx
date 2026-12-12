import type { Metadata } from 'next';
import './globals.css';
import { Footer } from '@/components/Footer';
import { Navbar } from '@/components/Navbar';

export const metadata: Metadata = {
  title: 'Trading Journal Web · NinjaTrader 8',
  description:
    'Bitácora y analítica local-first para futuros (MES / ES) de NinjaTrader 8.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className="dark">
      <body className="flex min-h-screen flex-col bg-[#090d16] text-slate-100 antialiased">
        <Navbar />
        <main className="mx-auto w-full max-w-[2400px] flex-1 px-5 py-6 lg:px-8">
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
