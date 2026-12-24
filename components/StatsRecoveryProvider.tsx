'use client';

import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { attemptStatsRecovery } from '@/lib/statsRecovery';
import Toast from './ui/Toast';

/**
 * Client component that attempts to recover player statistics on app load.
 * Shows a brief notification if stats were recovered.
 */
export default function StatsRecoveryProvider() {
  const [showNotification, setShowNotification] = useState(false);

  useEffect(() => {
    attemptStatsRecovery().then((wasRecovered) => {
      if (wasRecovered) {
        setShowNotification(true);
        // Hide notification after 4 seconds
        setTimeout(() => setShowNotification(false), 4000);
      }
    });
  }, []);

  if (!showNotification) return null;

  return (
    <div className="actual-size fixed top-20 inset-x-4 z-[300] flex justify-center pointer-events-none">
      <Toast tone="correct">
        <Check size={20} strokeWidth={3} aria-hidden="true" className="flex-shrink-0" />
        Your statistics have been restored!
      </Toast>
    </div>
  );
}
