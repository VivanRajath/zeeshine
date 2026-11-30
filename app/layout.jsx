import { Archivo } from 'next/font/google';
import './globals.css';

const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-archivo', display: 'swap' });

export const metadata = {
  title: 'Zeeshine Roofing Sheets',
  description: 'Zeeshine colour coated roofing sheets by Zeemium Industries — weather resistant, anti-corrosion, built to shine.',
  icons: { icon: '/images/zeeshine-logo.png' },
  formatDetection: { telephone: false },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover', // lets the sticky bar use the iPhone safe-area inset
  themeColor: '#ffffff',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>
        <noscript><style>{'.reveal{opacity:1!important;transform:none!important}.loader{display:none}'}</style></noscript>
        {children}
      </body>
    </html>
  );
}
