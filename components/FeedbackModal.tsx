'use client';

import { useState } from 'react';
import Link from 'next/link';
import Button from './ui/Button';
import ModalShell from './ui/ModalShell';

interface FeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  pageContext?: string;
}

const CATEGORIES = [
  { value: 'bug', label: 'Bug Report' },
  { value: 'suggestion', label: 'Suggestion' },
  { value: 'content', label: 'Content Issue' },
  { value: 'other', label: 'Other' },
];

const COOLDOWN_KEY = 'radiordle_feedback_cooldown';
const COOLDOWN_MS = 60000; // 1 minute between submissions

// Shared by the select and the textarea. 16px text, because an iPhone zooms in on anything smaller.
// The select's options get dark text, so they stay readable in the system's own list.
const FIELD_CLASS =
  'w-full px-3.5 rounded-xl border-2 border-line bg-ground text-white text-[16px] outline-none focus:border-amber';
const LABEL_CLASS = 'block mb-2 text-[14px] font-semibold leading-none text-muted';

export default function FeedbackModal({ isOpen, onClose, pageContext }: FeedbackModalProps) {
  const [category, setCategory] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Check client-side cooldown
    const lastSubmit = localStorage.getItem(COOLDOWN_KEY);
    if (lastSubmit && Date.now() - parseInt(lastSubmit) < COOLDOWN_MS) {
      setStatus('error');
      setErrorMessage('Please wait a moment before submitting again.');
      return;
    }

    if (!category) {
      setStatus('error');
      setErrorMessage('Please select a category.');
      return;
    }

    if (message.trim().length < 10) {
      setStatus('error');
      setErrorMessage('Message must be at least 10 characters.');
      return;
    }

    setStatus('submitting');
    setErrorMessage('');

    try {
      const response = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          message: message.trim(),
          pageContext,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setStatus('error');
        setErrorMessage(data.error || 'Failed to submit feedback.');
        return;
      }

      // Success
      localStorage.setItem(COOLDOWN_KEY, Date.now().toString());
      setStatus('success');
      setCategory('');
      setMessage('');
    } catch {
      setStatus('error');
      setErrorMessage('Network error. Please try again.');
    }
  };

  const handleClose = () => {
    setStatus('idle');
    setErrorMessage('');
    onClose();
  };

  return (
    <ModalShell onClose={handleClose} maxWidthClass="max-w-[460px]" ariaLabel="Send feedback">
      <div className="flex flex-col gap-5 font-sans">
        <h2 className="text-center font-baloo-2 font-extrabold text-[27px] sm:text-[32px] leading-[1.05]">Send Feedback</h2>

        {status === 'success' ? (
          <>
            <div role="status" className="rounded-2xl p-6 bg-success text-center">
              <p className="mb-1 font-baloo-2 font-bold text-[20px] leading-tight">Thank you!</p>
              <p className="text-[15px]">Your feedback has been submitted.</p>
            </div>
            <Button size="lg" variant="quiet" onClick={handleClose}>
              Close
            </Button>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div>
              <label htmlFor="feedback-category" className={LABEL_CLASS}>Category</label>
              <select
                id="feedback-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={`${FIELD_CLASS} h-12`}
                disabled={status === 'submitting'}
              >
                <option value="" className="text-ink">Select a category...</option>
                {CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value} className="text-ink">
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="feedback-message" className={LABEL_CLASS}>Message</label>
              <textarea
                id="feedback-message"
                value={message}
                onChange={(e) => setMessage(e.target.value.slice(0, 1000))}
                placeholder="Describe your feedback..."
                rows={5}
                className={`${FIELD_CLASS} block py-3 leading-[1.4] resize-none placeholder:text-dim`}
                disabled={status === 'submitting'}
              />
              <p className="mt-1.5 text-right text-[12px] text-dim">{message.length}/1000</p>
            </div>

            {status === 'error' && errorMessage && (
              <p role="alert" className="rounded-xl border-2 border-ring-error bg-error/30 px-4 py-3 text-[14px]">
                {errorMessage}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Button size="lg" variant="quiet" onClick={handleClose} disabled={status === 'submitting'}>
                Cancel
              </Button>
              <Button size="lg" type="submit" disabled={status === 'submitting'}>
                {status === 'submitting' ? 'Sending...' : 'Submit'}
              </Button>
            </div>

            <div className="flex justify-center pt-1.5 border-t-2 border-bar-line">
              <Link
                href="/about"
                className="flex items-center min-h-11 px-2 rounded-xl text-[14px] text-muted hover:text-white"
                onClick={handleClose}
              >
                Learn more about Radiordle
              </Link>
            </div>
          </form>
        )}
      </div>
    </ModalShell>
  );
}
