import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ArrowCheck from '@/components/anatomy/ArrowCheck';
import { findLibrary } from '@/lib/anatomy/source';
import { IS_REHEARSAL } from '@/lib/rehearsal';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Check the arrows', robots: { index: false } };

/** Every draft arrow, least certain first, to agree with or put right. On the test site only. */
export default async function ArrowsPage() {
  const source = IS_REHEARSAL ? await findLibrary() : null;
  if (!source) notFound();
  return <ArrowCheck base={source.base} path={source.path} />;
}
