import type { Metadata } from 'next';
import { ReactNode } from 'react';
import Image from 'next/image';
import AboutFeedbackButton from '@/components/AboutFeedbackButton';
import LegalModals from '@/components/LegalModals';
import PageHeader from '@/components/PageHeader';
import Button from '@/components/ui/Button';
import Panel from '@/components/ui/Panel';

export const metadata: Metadata = {
  title: 'About - Radiordle',
  description: 'Learn about Radiordle, the daily radiology puzzle game designed for medical students, radiology residents, and healthcare professionals.',
};

/** Content card used across the About screen. */
function AboutCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel card className="p-5 sm:p-7">
      <h2 className="mb-3 font-baloo-2 font-extrabold text-[22px] sm:text-[26px] leading-[1.1]">{title}</h2>
      <div className="space-y-3 text-[15px] leading-[1.6] text-white/85">{children}</div>
    </Panel>
  );
}

const HOW_TO_PLAY = [
  'View the medical image and make your best diagnosis guess',
  'After each incorrect guess, a new hint is revealed to help narrow down the diagnosis',
  'You have 5 attempts to guess the correct diagnosis',
  'Share your results and compare with colleagues!',
];

// The team — Kishan (left) and Tanmay (right).
const TEAM = [
  {
    name: 'Kishan Asokan',
    title: 'Co-Founder, Puzzle Creator & Platform Lead',
    job: 'MS4 @ McGovern',
    bio: "Builds and curates the complete daily case library, writes the accompanying diagnostic hints, designs the platform's UI, and manages releases and updates.",
    photo: '/headshot/Kishan_Radiordle.jpg',
  },
  {
    name: 'Tanmay Singh',
    title: 'Co-Founder & Tech Lead',
    job: 'Software Engineer',
    bio: "Established the platform's data architecture, built the puzzle rotation system and deployment infrastructure, and handles backend fixes and maintenance.",
    photo: '/headshot/Tanmay_Radiordle.jpg',
  },
];

export default function AboutPage() {
  return (
    <div className="actual-size text-white">
      <PageHeader />

      {/* The space at the end keeps the cookie banner from covering the last lines */}
      <main className="flex flex-col gap-4 sm:gap-5 w-full max-w-[680px] mx-auto px-4 pt-5 sm:px-5 sm:pt-8 pb-28">
        <AboutCard title="About Radiordle">
          <p>
            Radiordle is a daily radiology puzzle game inspired by Wordle. Each day, players are presented with a medical imaging case and must guess the correct diagnosis.
          </p>
          <p>
            New puzzles are released daily at midnight EST, featuring a variety of imaging modalities including X-rays, CT scans, MRIs, and ultrasounds.
          </p>
        </AboutCard>

        <AboutCard title="How to Play">
          <ol className="space-y-3">
            {HOW_TO_PLAY.map((text, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="w-4 shrink-0 font-bold text-amber">{i + 1}.</span>
                <span>{text}</span>
              </li>
            ))}
          </ol>
        </AboutCard>

        <AboutCard title="Meet the Team">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 sm:gap-6 pt-1">
            {TEAM.map((member) => (
              <div key={member.name} className="flex flex-col items-center text-center">
                <Image
                  src={member.photo}
                  alt={member.name}
                  width={128}
                  height={128}
                  className="w-32 h-32 mb-3.5 rounded-full border-2 border-line object-cover"
                />
                <h3 className="font-baloo-2 font-extrabold text-[20px] leading-tight text-white">{member.name}</h3>
                <p className="mt-1 font-semibold text-[14px] leading-[1.4] text-amber text-balance">{member.title}</p>
                <p className="mt-1 mb-2.5 text-[13px] text-muted">{member.job}</p>
                <p className="text-[14px]">{member.bio}</p>
              </div>
            ))}
          </div>
        </AboutCard>

        <AboutCard title="Contact & Contribute">
          <p>Have feedback, suggestions, or found a bug? We would love to hear from you!</p>
          <div className="grid sm:grid-cols-2 gap-3 pt-1">
            <Button
              size="lg"
              variant="quiet"
              href="https://github.com/kishanasokan/Radwordle"
              target="_blank"
              rel="noopener noreferrer"
              icon={
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.17 6.839 9.49.5.092.682-.217.682-.482 0-.237-.008-.866-.013-1.7-2.782.604-3.369-1.34-3.369-1.34-.454-1.156-1.11-1.464-1.11-1.464-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.087 2.91.831.092-.646.35-1.086.636-1.336-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.578 9.578 0 0112 6.836c.85.004 1.705.114 2.504.336 1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.578.688.48C19.138 20.167 22 16.418 22 12c0-5.523-4.477-10-10-10z" />
                </svg>
              }
            >
              GitHub Repository
            </Button>
            <AboutFeedbackButton />
          </div>
        </AboutCard>

        <AboutCard title="Image Sources & Credits">
          <p>
            All medical images used in Radiordle are sourced from open-source or free-use collections and are used in accordance with their respective licenses. We are grateful to the medical imaging community for making educational resources freely available.
          </p>
        </AboutCard>

        <AboutCard title="Disclaimer">
          <p>
            Radiordle is designed for entertainment and general educational interest only and does not provide medical advice. Users should consult a qualified healthcare professional for medical concerns. All images used are sourced from open-source or free-use collections and are used in accordance with their licenses.
          </p>
        </AboutCard>

        <LegalModals />

        <p className="text-center text-[13px] leading-[1.5] text-muted">
          © {new Date().getFullYear()} Radiordle. For educational and entertainment purposes only.
        </p>
      </main>
    </div>
  );
}
