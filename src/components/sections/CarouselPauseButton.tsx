import { Pause, Play } from "lucide-react";

interface CarouselPauseButtonProps {
  isPaused: boolean;
  onToggle: () => void;
}

/** Stops and restarts a carousel's automatic rotation (WCAG 2.2.2 Pause, Stop, Hide). */
export function CarouselPauseButton({ isPaused, onToggle }: CarouselPauseButtonProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="ml-2 flex h-11 w-11 items-center justify-center rounded-full text-gc-ink outline-none hover:text-gc-yellow focus-visible:ring-2 focus-visible:ring-gc-yellow"
      aria-label={isPaused ? "Play testimonials" : "Pause testimonials"}
    >
      {isPaused ? <Play className="h-5 w-5" aria-hidden="true" /> : <Pause className="h-5 w-5" aria-hidden="true" />}
    </button>
  );
}

/** True when the visitor asked the OS for reduced motion: carousels then start paused. */
export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
