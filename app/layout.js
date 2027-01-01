import { Inter } from 'next/font/google';
import Script from 'next/script';
import MotionLayer from './components/MotionLayer';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata = {
  title: {
    default: 'HAAT Delivery Tools',
    template: '%s',
  },
  description: 'HAAT delivery tools: distance & wrong-location refund calculator, restaurant delay calculator.',
};

// Runs before paint so the page never flashes the wrong theme: applies a
// stored preference, else the OS preference, else light.
const THEME_INIT_SCRIPT = `
(function () {
  try {
    var stored = localStorage.getItem('haat-theme');
    var theme = stored === 'dark' || stored === 'light'
      ? stored
      : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {}
})();
`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={inter.variable}>
        <Script id="theme-init" strategy="beforeInteractive">
          {THEME_INIT_SCRIPT}
        </Script>
        {/* Slow-drifting colour orbs + a faint dot grid behind every page. */}
        <div className="ambient" aria-hidden="true">
          <span className="ambient-orb ambient-orb-1" />
          <span className="ambient-orb ambient-orb-2" />
          <span className="ambient-orb ambient-orb-3" />
          <span className="ambient-grid" />
        </div>
        <MotionLayer />
        {children}
      </body>
    </html>
  );
}
