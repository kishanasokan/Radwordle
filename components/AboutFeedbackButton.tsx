'use client';

import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { useSound } from '@/hooks/useSound';
import FeedbackModal from './FeedbackModal';
import Button from './ui/Button';

/**
 * Client wrapper so the (server-rendered) About page and the privacy policy can open
 * the shared FeedbackModal from a "Send Feedback" button instead of navigating away.
 */
export default function AboutFeedbackButton({ pageContext = 'about' }: { pageContext?: string }) {
  const [open, setOpen] = useState(false);
  const { play } = useSound();
  const show = (next: boolean) => {
    play('tap');
    setOpen(next);
  };

  return (
    <>
      <Button size="lg" variant="quiet" icon={<MessageCircle size={18} aria-hidden="true" />} onClick={() => show(true)}>
        Send Feedback
      </Button>
      <FeedbackModal isOpen={open} onClose={() => show(false)} pageContext={pageContext} />
    </>
  );
}
