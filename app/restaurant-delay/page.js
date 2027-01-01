import DelayCalculator from '../components/DelayCalculator';
import PageBanner from '../components/PageBanner';

export const metadata = {
  title: 'Restaurant Delay Calculator · HAAT',
};

export default function RestaurantDelayPage() {
  return (
    <>
      <PageBanner
        variant="compact"
        title="Restaurant Delay Calculator"
        subtitle="Work out the courier's refund when the restaurant is late preparing the order."
        backHref="/"
      />

      <DelayCalculator />

      <footer className="app-footer">
        <span className="footer-credit">Created by Ahmad Zerie</span>
      </footer>
    </>
  );
}
