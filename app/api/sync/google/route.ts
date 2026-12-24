import { isGoogleOn, startSignIn } from '@/lib/sync/server/google';
import { answer, keepGoogle, syncChange, turnedOff } from '@/lib/sync/server/route';

/** Starts a sign-in with Google. The page goes to the address in the answer, and Google sends the player to callback/. */
export const POST = syncChange(async (request) => {
  if (!isGoogleOn()) return turnedOff();
  // syncChange has checked that this is the address of the site itself
  const { url, started } = startSignIn(new URL(request.headers.get('origin')!).origin);
  return keepGoogle(answer({ url }), { started });
});
