// Next.js runs this file in the browser before the page starts. `pnpm dev:phone` uses it to hide
// the development badge and its "1 Issue" label, which cover the guess box on a phone.
// The live site's build leaves this out.
if (process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_HIDE_DEV_BADGE === '1') {
  const style = document.createElement('style');
  style.textContent = 'nextjs-portal { display: none !important; }';
  document.head.append(style);
}
