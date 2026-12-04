import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Uses the Screen Wake Lock API to keep the device display awake while cooking.
 * Automatically re-acquires when returning to the tab and releases on unmount.
 */
export function useWakeLock() {
  const supported =
    typeof navigator !== 'undefined' && 'wakeLock' in navigator && Boolean(navigator.wakeLock);

  const [enabled, setEnabled] = useState(false);
  const [active, setActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  const acquire = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.wakeLock) return;
    try {
      const sentinel = await navigator.wakeLock.request('screen');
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
