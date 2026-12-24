'use client';

import { useState, useEffect } from 'react';
import Button from './ui/Button';

const COOKIE_CONSENT_KEY = 'radiordle_cookie_consent';

export type ConsentStatus = 'pending' | 'accepted';

export function getCookieConsent(): ConsentStatus {
  if (typeof window === 'undefined') return 'pending';

  try {
    const consent = localStorage.getItem(COOKIE_CONSENT_KEY);
    if (consent === 'accepted') {
      return 'accepted';
    }
    return 'pending';
  } catch {
    return 'pending';
  }
}

export function setCookieConsent(status: 'accepted'): void {
  if (typeof window === 'undefined') return;

  try {
    localStorage.setItem(COOKIE_CONSENT_KEY, status);
  } catch (error) {
    console.error('Error saving cookie consent:', error);
  }
}

interface CookieConsentProps {
  onConsentChange?: (accepted: boolean) => void;
}

export default function CookieConsent({ onConsentChange }: CookieConsentProps) {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    // Small delay to prevent flash on page load
    const timer = setTimeout(() => {
      const status = getCookieConsent();
      setIsVisible(status === 'pending');
    }, 100);

    return () => clearTimeout(timer);
  }, []);

  const handleAccept = () => {
    setCookieConsent('accepted');
    setIsVisible(false);
    onConsentChange?.(true);
  };

  if (!isVisible) return null;

  return (
    <div className="actual-size fixed inset-x-0 bottom-0 z-[200] px-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-4 sm:pb-4 animate-rise">
      <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-5 max-w-[800px] mx-auto px-4 py-3.5 sm:px-5 rounded-2xl border-2 border-line bg-bar shadow-float">
        <p className="flex-1 text-[13px] sm:text-[14px] leading-[1.45] text-white/85 text-center sm:text-left">
          Radiordle uses local storage to save your progress and stats in this browser.
          Finished games are sent to our database with a random player ID. By continuing, you agree to this.
        </p>
        <Button size="sm" onClick={handleAccept} className="flex-shrink-0 min-w-24">
          Got it
        </Button>
      </div>
    </div>
  );
}
