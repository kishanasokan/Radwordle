import { notFound } from 'next/navigation';
import FeaturedGame from '@/components/featured/FeaturedGame';
import { getAllConditions } from '@/lib/supabase';

/**
 * Plays an uploaded case before it is out: /featured/preview/1, or /featured/preview/c037. It works only
 * on a development server, and reads the local database unless ?live=1 is added. The game isn't saved or sent.
 */
export default async function FeaturedPreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ week: string }>;
  searchParams: Promise<{ live?: string }>;
}) {
  // The import is after this check, so a production build leaves the service key code out.
  if (process.env.NODE_ENV === 'production') return notFound();
  const { getPreviewCase } = await import('@/scripts/featured/preview');

  const { week } = await params;
  const previewCase = await getPreviewCase(week, (await searchParams).live === '1');
  if (!previewCase) return <p className="p-6 text-white">This case isn&apos;t uploaded yet. Run pnpm featured:upload first.</p>;

  // The site's own guess list may not have this answer yet
  const conditions = await getAllConditions();
  const { answer } = previewCase;
  if (!conditions.some(({ name }) => name.trim().toLowerCase() === answer.trim().toLowerCase())) {
    conditions.push({ id: 'preview-answer', name: answer, category: '', aliases: null });
  }
  return <FeaturedGame featuredCase={previewCase} conditions={conditions} notice="Preview, not out yet" preview />;
}
