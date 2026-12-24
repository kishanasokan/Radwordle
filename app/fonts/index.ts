/**
 * The site's two fonts, kept in this folder so a build never depends on Google Fonts.
 *
 * Only the basic Latin files load up front. fonts.css has the other characters and the resized
 * Arial shown until a font arrives. Next.js needs every value here written out in full, and it
 * doesn't put quotes round the fallback names, so those can't have a number in them.
 */
import localFont from 'next/font/local';
import './fonts.css';

// Body font (design system)
export const inter = localFont({
  src: './inter-latin.woff2',
  variable: '--font-inter',
  weight: '400 700',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  fallback: ['Inter Extended', 'Inter Fallback'],
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});

// Display font — headings, wordmark, buttons
export const baloo2 = localFont({
  src: './baloo-2-latin.woff2',
  variable: '--font-baloo-2',
  weight: '400 800',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  fallback: ['Baloo Extended', 'Baloo Fallback'],
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});
