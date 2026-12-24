'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { startSync } from '@/lib/sync/client';
import { hasDisconnectNews, markDisconnectNewsSeen, subscribeToSync } from '@/lib/sync/state';
import Toast from './ui/Toast';

const NOTICE_MS = 5000;

/**
 * Keeps every page in step with the player's other devices (FEATURED_PLAN.md §9.6). Without a connection
 * it shows nothing and sends nothing.
 */
export default function SyncProvider() {
  const hasNews = useSyncExternalStore(subscribeToSync, hasDisconnectNews, () => false);

  useEffect(() => startSync(), []);
  useEffect(() => {
    if (!hasNews) return;
    const timer = setTimeout(markDisconnectNewsSeen, NOTICE_MS);
    return () => clearTimeout(timer);
  }, [hasNews]);

  if (!hasNews) return null;
  return (
    <div className="actual-size fixed top-20 inset-x-4 z-[300] flex justify-center pointer-events-none">
      <Toast tone="neutral">Sync is off on this device</Toast>
    </div>
  );
}
