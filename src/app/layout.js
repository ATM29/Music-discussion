import './globals.css';

export const metadata = {
  title: 'Listening Room — listen together, live',
  description:
    'A shared listening room for music discussions. The host drops the needle, everyone hears the same 2-minute snippet at the same moment.',
  applicationName: 'Listening Room',
  openGraph: {
    title: 'Listening Room',
    description: 'Same song, same second. A live listening room for music discussions.',
    type: 'website',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#08070c',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
