import { useState, useEffect, useCallback } from 'react';
import { useViewerRegistry } from '@/utils/ViewerContext';


type UseScrollPositionOptions = {
  element: HTMLElement | null,
  // throttleMs?: number
}

/**
 * Hook for tracking and persisting scroll position
 * 
 * @param viewerId - Unique identifier for the viewer
 * @param options - Configuration options
 * @param options.element - DOM element to track scroll position (defaults to window)
 * @returns An object of { scrollPosition, saveScrollPosition, restoreScrollPosition }
 */
export default function useScrollPosition(viewerId: string, options?: UseScrollPositionOptions) {
  const registry = useViewerRegistry();
  const [scrollPosition, setScrollPosition] = useState(0);

  // Get current scroll position from the element or window
  const getScrollPosition = useCallback(() => {
    if (!options?.element && typeof window === 'undefined') return 0;

    return options?.element?.scrollTop ?? window.scrollY;
  }, [options?.element]);

  // Save scroll position to state and registry
  const saveScrollPosition = useCallback(() => {
    if (!viewerId) return;

    const position = getScrollPosition();
    setScrollPosition(position);
    registry.updateState(viewerId, { scrollPosition: position });
  }, [viewerId, getScrollPosition, registry]);

  // Restore scroll position from registry
  const restoreScrollPosition = useCallback(() => {
    if (!viewerId) return;

    const state = registry.getState(viewerId);
    if (state && typeof state.scrollPosition === 'number') {

      // Use requestAnimationFrame to ensure the DOM is ready
      requestAnimationFrame(() => {
        if (options?.element) {
          options.element.scrollTop = state.scrollPosition;
        } else if (window) {
          window.scrollTo(0, state.scrollPosition);
        }

        setScrollPosition(state.scrollPosition);
      });
    }
  }, [viewerId, options?.element, registry]);
  
  // Set up scroll event listener with throttling
  useEffect(() => {
    if (!viewerId) return;

    const target = options?.element ?? window;
    let ticking = false;
    let lastKnownScrollPosition = 0;

    const handleScroll = () => {
      lastKnownScrollPosition = getScrollPosition();

      if (!ticking) {
        window.requestAnimationFrame(() => {
          setScrollPosition(lastKnownScrollPosition);
          registry.updateState(viewerId, { scrollPosition: lastKnownScrollPosition });
          ticking = false;
        });

        ticking = true;
      }
    };

    target.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      target.removeEventListener('scroll', handleScroll);
    };
  }, [viewerId, options?.element, getScrollPosition, registry]);

  // Initialize from registry on mount
  useEffect(() => {
    if (!viewerId) return;

    const state = registry.getState(viewerId);
    if (state && typeof state.scrollPosition === 'number') {
      setScrollPosition(state.scrollPosition);
    } else {
      // Register initial position
      registry.register(viewerId, { scrollPosition: 0 });
    }
  }, [viewerId, registry]);

  return {
    scrollPosition,
    saveScrollPosition,
    restoreScrollPosition
  };
}
