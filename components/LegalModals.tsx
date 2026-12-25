'use client';

import { useState, type ReactNode } from 'react';
import { FileText, Lock } from 'lucide-react';
import { useSound } from '@/hooks/useSound';
import PrivacyPolicyContent from './PrivacyPolicyContent';
import Button from './ui/Button';
import ModalShell from './ui/ModalShell';

/** A long text in a popup, with its title above it. */
function LegalModal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <ModalShell onClose={onClose} maxWidthClass="max-w-[680px]" showClose ariaLabel={title}>
      <h2 className="mb-1.5 pr-8 font-extrabold text-[27px] sm:text-[32px] leading-[1.05]">{title}</h2>
      {children}
    </ModalShell>
  );
}

function TermsOfService() {
  return (
    <div className="space-y-5 font-sans text-[15px] leading-[1.6] text-white/85">
      <p className="text-[14px] text-muted">Last updated: January 12, 2025</p>

      <section className="space-y-2">
        <h3 className="font-baloo-2 font-bold text-[18px] leading-[1.25] text-white">1. Acceptance of Terms</h3>
        <p>By accessing and using Radiordle, you accept and agree to be bound by these Terms of Service. If you do not agree to these terms, please do not use the website.</p>
      </section>

      <section className="space-y-2">
        <h3 className="font-baloo-2 font-bold text-[18px] leading-[1.25] text-white">2. Description of Service</h3>
        <p>Radiordle is a free, web-based educational game that presents daily radiology puzzles. The service is provided &quot;as is&quot; and is intended for educational and entertainment purposes only.</p>
      </section>

      <section className="space-y-2">
        <h3 className="font-baloo-2 font-bold text-[18px] leading-[1.25] text-white">3. Medical Disclaimer</h3>
        <p className="font-semibold text-amber">IMPORTANT: Radiordle is NOT a medical diagnostic tool.</p>
        <ul className="list-disc list-outside space-y-1 ml-5">
          <li>The content is for educational and entertainment purposes only</li>
          <li>Do not use Radiordle for clinical decision-making</li>
          <li>Always consult qualified healthcare professionals for medical advice</li>
          <li>The diagnoses presented may be simplified for educational purposes</li>
          <li>We make no warranties about the accuracy or completeness of medical information</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h3 className="font-baloo-2 font-bold text-[18px] leading-[1.25] text-white">4. User Conduct</h3>
        <p>You agree not to:</p>
        <ul className="list-disc list-outside space-y-1 ml-5">
          <li>Use the service for any unlawful purpose</li>
          <li>Attempt to gain unauthorized access to our systems</li>
          <li>Interfere with or disrupt the service</li>
          <li>Submit false or misleading feedback</li>
          <li>Use automated systems to access the service excessively</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h3 className="font-baloo-2 font-bold text-[18px] leading-[1.25] text-white">5. Intellectual Property</h3>
        <p>The Radiordle name, logo, and original content are protected by intellectual property laws. Medical images are sourced from open-source collections and used in accordance with their respective licenses.</p>
      </section>

      <section className="space-y-2">
        <h3 className="font-baloo-2 font-bold text-[18px] leading-[1.25] text-white">6. Limitation of Liability</h3>
        <p>To the fullest extent permitted by law, Radiordle and its creators shall not be liable for any direct, indirect, incidental, special, or consequential damages resulting from:</p>
        <ul className="list-disc list-outside space-y-1 ml-5">
          <li>Use or inability to use the service</li>
          <li>Any medical decisions made based on content viewed on this site</li>
          <li>Unauthorized access to your data</li>
          <li>Any interruption or cessation of the service</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h3 className="font-baloo-2 font-bold text-[18px] leading-[1.25] text-white">7. Availability</h3>
        <p>We strive to keep Radiordle available 24/7, but we do not guarantee uninterrupted access. We may modify, suspend, or discontinue the service at any time without notice.</p>
      </section>

      <section className="space-y-2">
        <h3 className="font-baloo-2 font-bold text-[18px] leading-[1.25] text-white">8. Changes to Terms</h3>
        <p>We reserve the right to modify these Terms of Service at any time. Continued use of the service after changes constitutes acceptance of the new terms.</p>
      </section>

      <section className="space-y-2">
        <h3 className="font-baloo-2 font-bold text-[18px] leading-[1.25] text-white">9. Governing Law</h3>
        <p>These terms shall be governed by and construed in accordance with applicable laws, without regard to conflict of law principles.</p>
      </section>

      <section className="space-y-2">
        <h3 className="font-baloo-2 font-bold text-[18px] leading-[1.25] text-white">10. Contact</h3>
        <p>For questions about these Terms of Service, please contact us through our GitHub repository or feedback form.</p>
      </section>
    </div>
  );
}

export default function LegalModals() {
  const [shown, setShown] = useState<'privacy' | 'terms' | null>(null);
  const { play } = useSound();
  const show = (next: typeof shown) => {
    play('tap');
    setShown(next);
  };

  return (
    <>
      <div className="grid sm:grid-cols-2 gap-3">
        <Button size="lg" variant="quiet" icon={<Lock size={17} aria-hidden="true" />} onClick={() => show('privacy')}>
          Privacy Policy
        </Button>
        <Button size="lg" variant="quiet" icon={<FileText size={17} aria-hidden="true" />} onClick={() => show('terms')}>
          Terms of Service
        </Button>
      </div>

      {shown === 'privacy' && (
        <LegalModal title="Privacy Policy" onClose={() => show(null)}>
          <PrivacyPolicyContent headingLevel="h3" />
        </LegalModal>
      )}
      {shown === 'terms' && (
        <LegalModal title="Terms of Service" onClose={() => show(null)}>
          <TermsOfService />
        </LegalModal>
      )}
    </>
  );
}
