const preferenceKey = "jr-atelier-motion";
const reducedQuery = "(prefers-reduced-motion: reduce)";
export type MotionState = { enabled: boolean; reduced: boolean; saved: boolean };

// A device preference only. This never reads or changes family records.
export function mountAtelierMotion(painting: HTMLElement, notify: (state: MotionState) => void) {
  const root = document.documentElement, media = window.matchMedia(reducedQuery);
  let paused = false, saved = true, inView = false;
  try { paused = localStorage.getItem(preferenceKey) === "off"; } catch { saved = false; }
  function apply() {
    const enabled = !paused && !media.matches;
    root.dataset.jrMotion = enabled ? "on" : "off";
    painting.dataset.moving = enabled && inView && !document.hidden ? "true" : "false";
    if (!enabled || document.hidden) {
      document.querySelectorAll<HTMLElement>("[data-calendar-motion]").forEach(el => el.getAnimations?.().forEach(animation => animation.cancel()));
    }
    notify({ enabled, reduced: media.matches, saved });
  }
  const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
    inView = entries.some(entry => entry.isIntersecting); apply();
  });
  observer?.observe(painting);
  const storage = (event: StorageEvent) => {
    if (event.key === preferenceKey || event.key === null) { paused = event.newValue === "off"; apply(); }
  };
  media.addEventListener("change", apply);
  document.addEventListener("visibilitychange", apply);
  window.addEventListener("storage", storage);
  apply();
  return {
    toggle() {
      if (media.matches) return;
      paused = !paused;
      try { localStorage.setItem(preferenceKey, paused ? "off" : "on"); saved = true; } catch { saved = false; }
      apply();
    },
    dispose() {
      observer?.disconnect(); media.removeEventListener("change", apply);
      document.removeEventListener("visibilitychange", apply); window.removeEventListener("storage", storage);
      delete root.dataset.jrMotion; delete painting.dataset.moving;
    },
  };
}

export function motionEnabled() {
  return typeof document !== "undefined" && !document.hidden && document.documentElement.dataset.jrMotion === "on" && !window.matchMedia(reducedQuery).matches;
}
export function agendaScrollBehavior(): ScrollBehavior { return motionEnabled() ? "smooth" : "instant"; }
export function calendarTransition(element: HTMLElement | null) {
  if (!element || !motionEnabled() || !element.animate) return;
  const animation = element.animate([{ opacity: .76 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
  return () => animation.cancel();
}
