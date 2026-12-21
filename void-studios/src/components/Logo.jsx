import { Link } from 'react-router-dom'

/**
 * PWIET brand logo — temporary text wordmark.
 *
 * The old PNG wordmarks (logo-black.png / logo-cream.png) still show the
 * AKUMA artwork, so the header renders a text wordmark in the same display
 * font instead. Swap back to the image marks when AKUMA returns.
 *
 * `inverted` (header hover → olive bar) switches the wordmark to cream.
 */

export default function Logo({ className = '', inverted = false }) {
  return (
    <Link
      to="/"
      aria-label="PWIET — home"
      className={`inline-flex items-center ${className}`}
    >
      <span
        className={`font-wordmark leading-none tracking-[0.02em] transition-all duration-300 ${
          inverted ? 'text-bg-primary' : 'text-ink'
        } ${inverted ? 'text-3xl sm:text-4xl nav:text-[2.75rem]' : 'text-3xl sm:text-4xl nav:text-5xl'}`}
      >
        PWIET
      </span>
    </Link>
  )
}
