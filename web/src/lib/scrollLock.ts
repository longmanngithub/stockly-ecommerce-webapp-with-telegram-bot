let lockCount = 0;

function findScrollableAncestor(start: EventTarget | null): HTMLElement | null {
  let el = start instanceof HTMLElement ? start : null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.dataset.scrollLockAllow === "true") {
      return el;
    }
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    const isScrollable = (overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight + 1;
    if (isScrollable && el.closest('[data-scroll-lock-allow="true"]')) {
      return el;
    }
    el = el.parentElement;
  }
  return null;
}

let lastTouchY: number | null = null;

function onTouchStart(e: TouchEvent) {
  if (e.touches.length === 1) {
    lastTouchY = e.touches[0].clientY;
  }
}

function onWheel(e: WheelEvent) {
  if (lockCount <= 0) return;
  const target = e.target;
  const allowRoot = target instanceof HTMLElement ? target.closest('[data-scroll-lock-allow="true"]') : null;
  if (!allowRoot) {
    e.preventDefault();
    return;
  }
  const scrollable = findScrollableAncestor(target);
  if (!scrollable) {
    e.preventDefault();
    return;
  }
  const atTop = scrollable.scrollTop <= 0 && e.deltaY < 0;
  const atBottom =
    scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1 && e.deltaY > 0;
  if (atTop || atBottom) {
    e.preventDefault();
  }
}

function onTouchMove(e: TouchEvent) {
  if (lockCount <= 0) return;
  const target = e.target;
  const allowRoot = target instanceof HTMLElement ? target.closest('[data-scroll-lock-allow="true"]') : null;
  if (!allowRoot) {
    e.preventDefault();
    return;
  }
  const scrollable = findScrollableAncestor(target);
  if (!scrollable || scrollable.scrollHeight <= scrollable.clientHeight + 1) {
    e.preventDefault();
    return;
  }
  if (e.touches.length === 1 && lastTouchY !== null) {
    const dy = lastTouchY - e.touches[0].clientY;
    lastTouchY = e.touches[0].clientY;
    const atTop = scrollable.scrollTop <= 0 && dy < 0;
    const atBottom =
      scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1 && dy > 0;
    if (atTop || atBottom) {
      e.preventDefault();
    }
  }
}

/**
 * Non-destructive scroll lock: blocks background wheel/touch scroll & scroll-chaining
 * WITHOUT setting overflow:hidden on <html>/<body>, preserving CSS position:sticky
 * sidebars and headers cleanly regardless of current page scroll position.
 */
export function acquireScrollLock(): void {
  if (typeof window === "undefined") return;
  lockCount += 1;
  if (lockCount === 1) {
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
  }
}

export function releaseScrollLock(): void {
  if (typeof window === "undefined") return;
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) {
    lastTouchY = null;
    window.removeEventListener("wheel", onWheel);
    window.removeEventListener("touchstart", onTouchStart);
    window.removeEventListener("touchmove", onTouchMove);
  }
}
