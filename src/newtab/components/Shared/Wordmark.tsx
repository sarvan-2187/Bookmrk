import { cn } from '../../shared/utils';

/**
 * The brand: "bookmrk" with a ribbon standing in the gap where the name drops
 * its "a". Always set in Geist, whatever UI font the user picked, so the mark
 * keeps one shape. The ribbon takes the theme accent.
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Bookmrk"
      className={cn('inline-flex select-none items-baseline font-bold leading-none tracking-[-0.04em]', className)}
      // --wordmark-ink lets a theme pin the brand colour; none does today
      // (Glass used black, which vanished on its dark toolbar).
      style={{ fontFamily: 'var(--font-geist)', color: 'var(--wordmark-ink, var(--text))', textShadow: 'none' }}
    >
      <span aria-hidden="true">bookm</span>
      {/* --focus, not --accent: it is the token every theme keeps legible on
          its own surfaces, so the ribbon never sinks into dark glass. A theme
          whose surfaces vary too much for that sets --wordmark-ribbon. */}
      <svg aria-hidden="true" viewBox="0 0 24 36" className="mx-[0.04em] inline-block h-[0.74em] w-[0.5em]">
        <polygon points="0,0 24,0 24,36 12,27 0,36" fill="var(--wordmark-ribbon, var(--focus))" />
      </svg>
      <span aria-hidden="true">rk</span>
    </span>
  );
}
