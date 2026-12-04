import { useCallback, useEffect, useRef, useState } from 'react';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
}

interface NavigatorWithWakeLock extends Navigator {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

/**
 * Uses the Screen Wake Lock API to keep the device display awake while cooking.
 * Automatically re-acquires when returning to the tab and releases on unmount.
 */
export function useWakeLock() {
  const supported =
    typeof navigator !== 'undefined' &&
    Boolean((navigator as NavigatorWithWakeLock).wakeLock?.request);

  const [enabled, setEnabled] = useState(false);
  const [active, setActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  const acquire = useCallback(async () => {
    const nav = navigator as NavigatorWithWakeLock;
    if (!nav.wakeLock?.request) return;
    try {
      const sentinel = await nav.wakeLock.request('screen');
      sentinelRef.current = sentinel;
      setActive(true);
      sentinel.addEventListener('release', () => {
        setActive(false);
      });
    } catch {
      setActive(false);
    }
  }, []);

  const release = useCallback(async () => {
    if (sentinelRef.current && !sentinelRef.current.released) {
      try {
        await sentinelRef.current.release();
      } catch {
        // ignore release errors
      }
    }
    sentinelRef.current = null;
    setActive(false);
  }, []);

  useEffect(() => {
    if (enabled) {
      void acquire();
    } else {
      void release();
    }
  }, [enabled, acquire, release]);

  useEffect(() => {
    if (!enabled) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [enabled, acquire]);

  useEffect(() => {
    return () => {
      void release();
    };
  }, [release]);

  const toggle = useCallback(() => {
    setEnabled((prev) => !prev);
  }, []);

  return { supported, enabled, active, toggle };
}
