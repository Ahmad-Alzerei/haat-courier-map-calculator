import Link from 'next/link';
import PageBanner from './components/PageBanner';
import { RouteIcon, ClockIcon, ArrowIcon } from './components/icons';

export const metadata = {
  title: 'HAAT Delivery Tools',
};

export default function Home() {
  return (
    <>
      <PageBanner
        variant="hero"
        title="HAAT Delivery Tools"
        subtitle="Pick a tool to get started."
      />

      <main className="container">
        <div className="choice-grid">
          <Link href="/distance-calculator" className="choice-card choice-card-distance">
            <span className="choice-icon">
              <RouteIcon />
            </span>
            <span className="choice-title">Distance &amp; Refund Calculator</span>
            <span className="choice-desc">
              Get the straight-line distance between two points and the wrong-location refund in ₪.
            </span>
            <span className="choice-cta">
              Open <ArrowIcon />
            </span>
          </Link>

          <Link href="/restaurant-delay" className="choice-card choice-card-delay">
            <span className="choice-icon">
              <ClockIcon />
            </span>
            <span className="choice-title">Restaurant Delay Calculator</span>
            <span className="choice-desc">Work out driver compensation for restaurant pickup delays.</span>
            <span className="choice-cta">
              Open <ArrowIcon />
            </span>
          </Link>
        </div>
      </main>

      <footer className="app-footer">
        <span className="footer-credit">Created by Ahmad Zerie</span>
      </footer>
    </>
  );
}
