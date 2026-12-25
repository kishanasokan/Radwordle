'use client';

import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { recoverFeaturedGames } from '@/lib/featuredRecovery';
import { attemptStatsRecovery } from '@/lib/statsRecovery';
import Toast from './ui/Toast';

/**
 * Client component that attempts to recover player statistics on app load, for the daily and the
 * Featured Case. Shows a brief notification if stats were recovered.
 */
export default function StatsRecoveryProvider() {
  const [notification, setNotification] = useState<string | null>(null);

  useEffect(() => {
    const notify = (text: string) => {
      setNotification(text);
      // Hide notification after 4 seconds
      setTimeout(() => setNotification(null), 4000);
    };
    const daily = attemptStatsRecovery();
    daily.then((wasRecovered) => {
      if (wasRecovered) notify('Your statistics have been restored!');
    });
    // When both come back, one message is enough
    Promise.all([daily, recoverFeaturedGames()]).then(([hasDaily, hasFeatured]) => {
      if (hasFeatured && !hasDaily) notify('Your Featured Case stats have been restored!');
    });
  }, []);

  if (!notification) return null;

  return (
    <div className="actual-size fixed top-20 inset-x-4 z-[300] flex justify-center pointer-events-none">
      <Toast tone="correct">
        <Check size={20} strokeWidth={3} aria-hidden="true" className="flex-shrink-0" />
        {notification}
      </Toast>
    </div>
  );
}
