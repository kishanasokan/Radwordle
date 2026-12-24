import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCaseByNumber } from '@/lib/featured';
import { getDayNumber } from '@/lib/gameLogic';
import { lastOpenDay } from '@/lib/rehearsal';
import { renderCase } from '../renderCase';

// As short as on /featured, so "no such case yet" is forgotten soon after the case comes out
export const revalidate = 60;

/** No case is built ahead of time. With this, each one is kept after its first visit. */
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ n: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { n } = await params;
  return {
    title: `Radiopaedia Featured Case #${n}`,
    alternates: { canonical: `/featured/${n}` },
    other: { 'theme-color': '#1d1238' },
  };
}

/** Any released Featured Case, by its number. */
export default async function FeaturedCasePage({ params }: Props) {
  const { n } = await params;
  if (!/^[1-9]\d{0,3}$/.test(n)) notFound();
  return renderCase(() => getCaseByNumber(Number(n), lastOpenDay(getDayNumber())));
}
