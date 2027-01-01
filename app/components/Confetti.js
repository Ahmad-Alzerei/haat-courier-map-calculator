// A one-shot burst of confetti from the centre of its parent (which needs
// `position: relative`). Re-keying it (new `burstKey`) replays the burst; the
// pieces' directions are fixed by index so server and client render the same
// markup. Shared by the distance and restaurant-delay tools.
const CONFETTI_COLORS = ['#e4231c', '#ffc72c', '#1c6fe4', '#34d399', '#ff7ab8', '#8b5cf6'];
const CONFETTI_COUNT = 16;

export default function Confetti({ burstKey }) {
  if (!burstKey) return null;
  return (
    <span className="confetti" aria-hidden="true">
      {Array.from({ length: CONFETTI_COUNT }, (_, i) => {
        const angle = (i / CONFETTI_COUNT) * Math.PI * 2;
        const dist = 70 + (i % 4) * 18;
        return (
          <span
            key={i}
            className="confetti-piece"
            style={{
              '--tx': `${Math.cos(angle) * dist}px`,
              '--ty': `${Math.sin(angle) * dist - 20}px`,
              '--rot': `${(i % 2 ? 1 : -1) * (180 + i * 25)}deg`,
              background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              animationDelay: `${(i % 3) * 40}ms`,
            }}
          />
        );
      })}
    </span>
  );
}

