import { useState, useEffect } from 'react';

/**
 * Custom hook for managing fullscreen mode
 *
 * @param options - Configuration options
 * @param options.element - Function returning DOM element to make fullscreen, or null to use document.documentElement
 * @returns An object of { isFullscreen, toggleFullscreen, enterFullscreen, exitFullscreen }
 */
export default function useFullscreen(options: { element: (() => HTMLElement | null) | HTMLElement | null } = { element: null }) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Handle fullscreen change events
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(
        document.fullscreenElement !== null ||
        /* @ts-ignore */
        document.webkitFullscreenElement !== null
      );
    };

    // Add event listeners
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    // Cleanup event listeners on unmount
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, []);

  useEffect(() => {
    // Clean up body overflow when component unmounts or fullscreen changes
    const cleanupBodyOverflow = () => {
      if (isFullscreen) {
        document.body.style.overflow = 'hidden';
      } else {
        document.body.style.overflow = '';
      }
    };

    // Apply body overflow style
    cleanupBodyOverflow();

    return () => {
      document.body.style.overflow = '';
    }
  }, [isFullscreen]);

  const enterFullscreen = () => {
    // Resolve element dynamically - support both function and direct element
    let element: HTMLElement | null = null;
    if (typeof options.element === 'function') {
      element = options.element();
    } else {
      element = options.element;
    }

    const targetElement = element || document.documentElement;

    if (targetElement.requestFullscreen) {
      void targetElement.requestFullscreen();
    /* @ts-ignore */
    } else if (targetElement.webkitRequestFullscreen) {
      /* @ts-ignore */
      targetElement.webkitRequestFullscreen();
    }
  };

  const exitFullscreen = () => {
    if (document.exitFullscreen) {
      void document.exitFullscreen();
    /* @ts-ignore */
    } else if (document.webkitExitFullscreen) {
      /* @ts-ignore */
      document.webkitExitFullscreen();
    }
  };

  const toggleFullscreen = () => {
    if (isFullscreen) {
      exitFullscreen();
    } else {
      enterFullscreen();
    }
  };

  return {
    isFullscreen,
    toggleFullscreen,
    enterFullscreen,
    exitFullscreen
  };
}
