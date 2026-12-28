import { ReactNode } from 'react';
import AboutFeedbackButton from './AboutFeedbackButton';

/**
 * The one copy of the privacy policy, shown at /privacy and in the About page's popup.
 *
 * Every sentence describes what the code does today. When a change alters what the site saves,
 * sends or shares, change this text and PRIVACY_LAST_UPDATED in the same pull request.
 */
export const PRIVACY_LAST_UPDATED = 'December 25, 2026';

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
        'You don’t need an account, a name or an email address to play.',
        'Your progress and stats are saved in your browser.',
        'When you finish a game, the result is sent to our database with a random player ID.',
        'If you choose to sync your devices with Google, we also keep your games and stats, so your other devices can show them. You can delete that copy on the Save progress page.',
        'We don’t keep the email address of your Google account, only a shortened form of it.',
        'We don’t show ads, sell your data, or follow you on other websites.',
      ))}

      {section('1. What is saved in your browser', <>
        {list(
          <><strong>Your games:</strong> your guesses, the hints you’ve seen, and whether you won. For a Featured Case, also when you started, which pictures you opened, and which image you left each one on.</>,
          <><strong>Your stats:</strong> games played, wins, streaks, number of guesses, and time spent guessing. The Featured Case has its own stats.</>,
          <><strong>In Learn Anatomy:</strong> for each structure, how often you were asked and how often you were right, your best scores, your last filters, the name you play friends with, and which scans came up. If you report a question or play a friend, also a random code for this browser, and in a Blitz with a friend your answers so far.</>,
          <><strong>A list of your finished games:</strong> for each, which puzzle or case it was, whether you played it as the daily or from the archive, when you finished it, how long it took, and how it ended. This list stays in your browser unless you use Save progress.</>,
          <><strong>If you use Save progress:</strong> a copy of what is saved for all your devices, and a copy of what this browser had before you first synced it.</>,
          <><strong>Your player ID:</strong> a code your browser makes from the time and random characters when you first open a daily puzzle or finish a Featured Case.</>,
          <><strong>Small settings,</strong> such as whether sound is on, that you closed the storage notice, which Featured Case popups you have seen or turned off, and when you last sent feedback.</>,
        )}
        <p>
          The player ID is saved in three places in your browser, so your stats can be restored if some of its storage is cleared. One of them is a cookie that lasts one year. Like any cookie, it is sent to our website when you visit.
        </p>
        <p>
          If you use Save progress, two more cookies keep this browser synced. One holds a random key. The other only says that there is one, so this browser can sync again by itself after its other storage is cleared. Both last one year from your last visit, and are removed when you stop syncing this device. If you sign in with Google, another cookie remembers that sign-in for up to 15 minutes. Our site sets no other cookies.
        </p>
      </>)}

      {section('2. What is sent to us', <>
        <p>
          <strong>When you finish a daily, archive or Featured Case game,</strong> we save the puzzle or case number, whether you won, your guesses, how many hints you saw, how long a win took, whether you were the first to solve it, the date and time, and your player ID. For a Featured Case, we also save whether you started it during its own week. Unfinished games aren’t sent unless you use Save progress.
        </p>
        <p>
          <strong>When you play Learn Anatomy,</strong> we don’t save who answered. At the end of a session we get how often each highlighted structure was answered right and wrong, and add that to the totals of all players. They help us find highlights that are wrong.
        </p>
        <p>
          <strong>When you report a question in Learn Anatomy,</strong> we save which one it was, the reason you picked, the date and time, and a scrambled form of the random code in your browser, so that each browser counts once. If you say that your answer should count, we also save what you typed.
        </p>
        <p>
          <strong>When you play a friend in Learn Anatomy,</strong> we save the match: its structures and settings, who got each point, how many answers were right and wrong, when each player was last there, and the names you both chose, if any. Your friend sees your score and that name, and nothing else about you. You can play without a name. We tell the two players apart by a scrambled form of the random code in each browser, and limit how many matches can be made with a scrambled code made from the IP address of whoever makes one.
        </p>
        <p>
          We use the results of finished games to show how you compare with other players and to restore your stats. The player ID isn’t connected to your name or email address, but it does link the games played in the same browser.
        </p>
        <p>
          <strong>If your stats are missing</strong> but your browser still has your player ID, the site sends us the ID to look up your past results and restore your stats and finished Featured Cases. It also checks this once if you have never finished a Featured Case, because it can’t tell that from lost data. To limit how often this can be done, the website’s server briefly remembers a scrambled code made from your IP address. That code isn’t saved in our database.
        </p>
        <p>
          <strong>If you use Save progress,</strong> which is optional, you sign in with Google and we save what your devices need to show the same progress:
        </p>
        {list(
          'your games, including unfinished ones: the puzzle or case, your guesses and how close they were, how many hints you saw, how long you took, when you finished, and for a Featured Case the day you started',
          'the stats each device had when you started syncing it, and its total time spent guessing',
          'for Learn Anatomy, how often you were asked each structure and were right, and your best scores',
          'for each device, its player ID, its type (such as “iPhone, Safari”), when you started syncing it, when it was last used, and a scrambled version of its key, which can’t be turned back',
          'for each Google account you use, a scrambled version of its ID, which can’t be turned back, and a shortened form of its email address, such as k•••@gmail.com',
        )}
        <p>
          <strong>You sign in on Google’s own page.</strong> Google then tells us your account’s ID and email address, and we save them only in the two forms above. We don’t see your password, and we don’t ask Google for your name, your photo or anything else. We use the ID to find your saved progress, and the shortened address to show you which account you used.
        </p>
        <p>
          We use what Save progress keeps only to show your progress on your devices. When you start syncing a device, the site also looks up the results that were already saved with its player ID, to tell daily games from archive games.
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
          If you sign in with Google, Google knows that you used your account for Radiordle, and its own privacy policy covers that. We don’t send Google your games or stats.
        </p>
        <p>
          We don’t sell your data or give it to anyone else, and we don’t use advertising or third-party analytics services. We do show totals from all players, such as the win rate. Links to other websites lead to pages with their own privacy policies.
        </p>
      </>)}

      {section('4. How long it is kept', <>
        <p>What is saved in your browser stays there until you clear it, except the cookies, which expire as described in section 1.</p>
        <p>Finished games, feedback, and the totals and reports of Learn Anatomy in our database have no automatic end date. They stay until we delete them.</p>
        <p>A match with a friend can’t be opened after 24 hours. It is erased when someone makes a new match after that.</p>
        <p>What you keep with Save progress stays until you delete it. We then hide it at once and keep it for 30 days, so you can bring it back with your Google account. After that it can’t be opened, and it is erased.</p>
      </>)}

      {section('5. Your choices', list(
        <><strong>Clear your browser’s data for this site</strong> to remove your progress, stats and player ID from that device. If only some of it is cleared, the site may restore your stats. Results already sent to us stay in our database.</>,
        <><strong>Delete your saved progress</strong> on the Save progress page, from any synced device. You can download a copy there first. If you stop syncing a device, it only stops sending and receiving, and games it already received stay in its browser. Neither one removes the results described under “When you finish a game”. Removing Radiordle in the settings of your Google account doesn’t delete your saved progress either.</>,
        <><strong>Ask what we hold, or ask us to delete it.</strong> To find your games we need your player ID, which you can see <a href="/api/set-player-id" target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>on this page</a> in the browser you play in. To find your feedback, tell us roughly when you sent it and what it said.</>,
      ))}

      {section('6. Security', <p>
        Everything you send us travels over an encrypted connection (HTTPS). Your player ID isn’t a password. Anyone who has it could look up the stats saved with it, so don’t post it publicly. If you use Save progress, anyone who can use your Google account or one of your synced devices can see your saved progress, change it or delete it. You can remove a device on the Save progress page.
      </p>)}

      {section('7. Children', <p>
        Radiordle is an educational game for all ages. You can play without giving us your name, age or contact details. Signing in with Google is optional, and we keep only a shortened form of the address. We don’t knowingly collect personal information from children under 13.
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
