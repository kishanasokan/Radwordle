import { ReactNode } from 'react';
import AboutFeedbackButton from './AboutFeedbackButton';

/**
 * The one copy of the privacy policy, shown at /privacy and in the About page's popup.
 *
 * Every sentence describes what the code does today. When a change alters what the site saves,
 * sends or shares, change this text and PRIVACY_LAST_UPDATED in the same pull request.
 */
export const PRIVACY_LAST_UPDATED = 'December 24, 2026';

const LINK_CLASS = 'underline underline-offset-2 hover:text-white';

interface PrivacyPolicyContentProps {
  /** Level of the section headings: h2 under the page's title, h3 under the popup's. */
  headingLevel: 'h2' | 'h3';
}

export default function PrivacyPolicyContent({ headingLevel: Heading }: PrivacyPolicyContentProps) {
  const section = (title: string, children: ReactNode) => (
    <section className="space-y-2">
      <Heading className="font-baloo-2 font-bold text-[18px] leading-[1.25] text-white">{title}</Heading>
      {children}
    </section>
  );
  const list = (...items: ReactNode[]) => (
    <ul className="list-disc list-outside space-y-1 ml-5">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );

  return (
    <div className="space-y-5 font-sans text-[15px] leading-[1.6] text-white/85">
      <p className="text-[14px] text-muted">Last updated: {PRIVACY_LAST_UPDATED}</p>

      {section('The short version', list(
        'There are no accounts, and you don’t need to give a name or email address to play.',
        'Your progress and stats are saved in your browser.',
        'When you finish a game, the result is sent to our database with a random player ID.',
        'We don’t show ads, sell your data, or follow you on other websites.',
      ))}

      {section('1. What is saved in your browser', <>
        {list(
          <><strong>Your games:</strong> your guesses, the hints you’ve seen, and whether you won. For a Featured Case, also when you started, which pictures you opened, and which image you left each one on.</>,
          <><strong>Your stats:</strong> games played, wins, streaks, number of guesses, and time spent guessing. The Featured Case has its own stats.</>,
          <><strong>A list of your finished games:</strong> for each, which puzzle or case it was, whether you played it as the daily or from the archive, when you finished it, how long it took, and how it ended. This list stays in your browser.</>,
          <><strong>Your player ID:</strong> a code your browser makes from the time and random characters when you first open a daily puzzle or finish a Featured Case.</>,
          <><strong>Small settings,</strong> such as whether sound is on, that you closed the storage notice, which Featured Case popups you have seen or turned off, and when you last sent feedback.</>,
        )}
        <p>
          The player ID is saved in three places in your browser, so your stats can be restored if some of its storage is cleared. One of them is a cookie that lasts one year. Like any cookie, it is sent to our website when you visit. It is the only cookie our site sets.
        </p>
      </>)}

      {section('2. What is sent to us', <>
        <p>
          <strong>When you finish a daily, archive or Featured Case game,</strong> we save the puzzle or case number, whether you won, your guesses, how many hints you saw, how long a win took, whether you were the first to solve it, the date and time, and your player ID. For a Featured Case, we also save whether you started it during its own week. Unfinished games aren’t sent.
        </p>
        <p>
          We use these results to show how you compare with other players and to restore your stats. The player ID isn’t connected to your name or email address, but it does link the games played in the same browser.
        </p>
        <p>
          <strong>If your stats are missing</strong> but your browser still has your player ID, the site sends us the ID to look up your past results and restore your stats and finished Featured Cases. It also checks this once if you have never finished a Featured Case, because it can’t tell that from lost data. To limit how often this can be done, the website’s server briefly remembers a scrambled code made from your IP address. That code isn’t saved in our database.
        </p>
        <p>
          <strong>When you send feedback,</strong> we save your message, its category, the page or puzzle you sent it from, the date and time, and a scrambled code made from your IP address. The code limits how many messages can be sent in a day. Please don’t include patient information.
        </p>
      </>)}

      {section('3. Services we use', <>
        <p>
          Vercel runs our website, Supabase holds our database, and Cloudflare delivers puzzle images. As with any website, these services receive your IP address and basic browser details when your browser connects to them.
        </p>
        <p>
          We don’t sell your data or give it to anyone else, and we don’t use advertising or third-party analytics services. We do show totals from all players, such as the win rate. Links to other websites lead to pages with their own privacy policies.
        </p>
      </>)}

      {section('4. How long it is kept', <>
        <p>What is saved in your browser stays there until you clear it, except the cookie, which expires after one year.</p>
        <p>Finished games and feedback in our database have no automatic end date. They stay until we delete them.</p>
      </>)}

      {section('5. Your choices', list(
        <><strong>Clear your browser’s data for this site</strong> to remove your progress, stats and player ID from that device. If only some of it is cleared, the site may restore your stats. Results already sent to us stay in our database.</>,
        <><strong>Ask what we hold, or ask us to delete it.</strong> To find your games we need your player ID, which you can see <a href="/api/set-player-id" target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>on this page</a> in the browser you play in. To find your feedback, tell us roughly when you sent it and what it said.</>,
      ))}

      {section('6. Security', <p>
        Everything you send us travels over an encrypted connection (HTTPS). Your player ID isn’t a password. Anyone who has it could look up the stats saved with it, so don’t post it publicly.
      </p>)}

      {section('7. Children', <p>
        Radiordle is an educational game for all ages. We don’t ask players for their name, age or contact details, and we don’t knowingly collect personal information from children under 13.
      </p>)}

      {section('8. Changes to this policy', <p>
        If we change this policy, we’ll post the new version here with a new date.
      </p>)}

      {section('9. Contact', <>
        <p>
          Send us a message with the button below, and include an email address if you’d like a reply. You can also write on our{' '}
          <a href="https://github.com/kishanasokan/radwordle/issues" target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>GitHub page</a>, but anyone can read what you post there.
        </p>
        <div className="flex pt-2">
          <AboutFeedbackButton pageContext="privacy" />
        </div>
      </>)}
    </div>
  );
}
