import { notFound } from 'next/navigation';

/**
 * Shows an uploaded case before it is out: /featured/preview/1, or /featured/preview/c037. It works only
 * on a development server, and reads the local database unless ?live=1 is added. C09 makes it playable.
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
  return <pre className="h-full overflow-auto whitespace-pre-wrap p-6 text-sm text-white">{JSON.stringify(previewCase, null, 2)}</pre>;
}
