import type { NextConfig } from "next";

// This branch is the launch rehearsal (lib/rehearsal.ts). It must never become the live website or use its database
const isRehearsal = process.env.NEXT_PUBLIC_REHEARSAL === '1';
if (isRehearsal || process.env.VERCEL) {
  const LIVE_DATABASE = 'ycxpdwzbelkwfuylnuoe';
  const problem =
    (!isRehearsal && 'NEXT_PUBLIC_REHEARSAL=1 is needed') ||
    (process.env.VERCEL_ENV === 'production' && 'it can’t be the live website') ||
    (process.env.NEXT_PUBLIC_SUPABASE_URL?.includes(LIVE_DATABASE) && 'it can’t use the live database') ||
    (!process.env.REHEARSAL_PASSWORD && 'REHEARSAL_PASSWORD is needed') ||
    (process.env.NEXT_PUBLIC_SYNC_ENABLED !== 'true' && 'NEXT_PUBLIC_SYNC_ENABLED=true is needed');
  if (problem) throw new Error(`This is the launch rehearsal: ${problem}.`);
}

// Google is the only way to sync, so without these the Save progress page would have nothing that works
const missing = ['SYNC_PEPPER', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'].filter((name) => !process.env[name]);
if (process.env.NEXT_PUBLIC_SYNC_ENABLED === 'true' && missing.length > 0) {
  throw new Error(`Sync is on (NEXT_PUBLIC_SYNC_ENABLED), so this is needed too: ${missing.join(', ')}`);
}

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.supabase.co',
        pathname: '/storage/v1/object/**',
      },
      {
        protocol: 'https',
        hostname: 'ycxpdwzbelkwfuylnuoe.supabase.co',
      },
      {
        protocol: 'https',
        hostname: '**.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'lh4.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'lh5.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'images.radiordle.org',
      },
      {
        protocol: 'https',
        hostname: 'ars.els-cdn.com',
      },
    ],
    unoptimized: true,
  },
};

export default nextConfig;
