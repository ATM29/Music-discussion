import './globals.css';

export const metadata = {
  title: 'Wanna listen to some tunes?',
  description:
    'A shared room for music discussions. The host drops the needle, everyone hears the same 2-minute snippet at the same moment.',
  applicationName: 'Wanna listen to some tunes?',
  openGraph: {
    title: 'Wanna listen to some tunes?',
    description: 'Same song, same second. A live room for music discussions.',
    type: 'website',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#0a0612',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
