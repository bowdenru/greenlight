import { legalLine } from '../lib/brand.mjs';
import Link from 'next/link';
import { me } from '../lib/supabase';

export const metadata = { title: 'How it works · Greenlight' };

export default async function Guide() {
  const { profile } = await me().catch(() => ({ profile: null }));
  const approver = profile?.role === 'approver';
  return (
    <div className="guide">
      <h1>How Greenlight works</h1>
      <p className="sub">Every post moves left to right across the board. Nothing goes live until an approver gives it the green light.</p>

      <ol className="guide-flow" aria-label="The steps">
        <li><b>Idea</b><span>Anyone pastes ideas</span></li>
        <li><b>Request</b><span>A post we want made</span></li>
        <li><b>Editing</b><span>Being filmed and cut</span></li>
        <li><b>Review</b><span>Emily or Scott watch it</span></li>
        <li><b>Approved</b><span>Schedule it or post it</span></li>
        <li><b>Posted</b><span>Live, then archived</span></li>
      </ol>

      <section className="card">
        <h2>The one rule</h2>
        <p>A post can only be marked approved or posted when its <b>latest</b> version was approved by an approver <b>who didn’t make it</b>, with all five brand checks ticked. Greenlight enforces this itself, so it can’t be skipped by accident.</p>
      </section>

      <section className="card">
        <h2>Finding your next step</h2>
        <ul>
          <li><b>Board:</b> every post, in its column. Cards say whose turn it is (<span className="turn-tag mine">Your turn</span> tags are green).</li>
          <li><b>My work:</b> only what’s waiting on you. The red number in the top bar is how many.</li>
          <li><b>Tap any card</b> to open it. The green box at the top tells you the next step and shows the one button you need.</li>
          <li><b>Email:</b> at most one summary every 30 minutes, only when something changed. You never get emailed about your own changes.</li>
        </ul>
      </section>

      <div className="guide-roles">
        <section className={`card ${approver ? 'mine' : ''}`}>
          <h2>Approvers (Emily, Scott)</h2>
          <ol>
            <li><b>Add ideas:</b> press <b>+ Ideas</b> and paste a list from ChatGPT, Grok or anywhere. Each line becomes a card. Press <b>Make request</b> on the good ones.</li>
            <li>Or press <b>+ Request</b> to ask for a specific post. Add the details, due date and where it posts.</li>
            <li>When a card says <b>Needs review</b>, open it and watch the video.</li>
            <li>To ask for a change, pause the video and type a note. It pins to that moment.</li>
            <li>Press <b>Approve</b>, or <b>Send back</b> with a note saying what to change. A note is required to send back.</li>
            <li>When you approve, you can <b>suggest a day</b> (and a time) for it to go out. That’s it: the Content Manager schedules it.</li>
            <li>You get one email when something is <b>waiting on you</b>, at most every 30 minutes.</li>
          </ol>
        </section>
        <section className={`card ${!approver ? 'mine' : ''}`}>
          <h2>Content managers (Russell)</h2>
          <ol>
            <li>Open a request and press <b>Start editing</b>. Your name goes on the card.</li>
            <li>When it’s cut, upload the video (up to 50 MB) or paste a link, write the caption, and tick the five brand checks.</li>
            <li>Press <b>Send for review</b>. It waits for Emily or Scott.</li>
            <li>If it comes back, the change note is at the top. Fix it and send a new version.</li>
            <li>Once approved, you schedule it. If Emily or Scott suggested a day, it’s filled in for you; pick the final day and time. <b>Schedule</b> sends it to Metricool for Instagram, Facebook, TikTok and YouTube Shorts and it posts itself. Or <b>Post it yourself</b>: download the video, copy the caption, post it from Instagram or Edits with a trending sound, then press <b>It’s posted</b>.</li>
          </ol>
        </section>
      </div>

      <section className="card">
        <h2>The five brand checks</h2>
        <ul>
          <li>Real footage only (no AI-made or AI-altered park shots)</li>
          <li>No closed or off-season attractions in frame</li>
          <li>Captions and on-screen text are correct and readable</li>
          <li>Brand look: logo, fonts and colors</li>
          <li>Required offer or legal line is there (if it’s a promo)</li>
        </ul>
        <p className="muted">If any box is left unticked, the post can only be sent back, not approved.</p>
      </section>

      <section className="card" id="brand">
        <h2>Brand rules</h2>
        <p className="muted" style={{ marginTop: 0 }}>From the park’s brand folder: the Warner Bros. guidelines, the franchise brand standards and the 2027 Jellystone Park™ Zion standards. The caption box checks the words for you as you type.</p>
        <h3>Words</h3>
        <ul>
          <li>Always the full names: <b>Jellystone Park, Yogi Bear, Boo Boo, Cindy Bear, Ranger Smith</b>. Never “Yogi”, “Jellystone”, “Cindy” or “Boo Boo Bear”.</li>
          <li>Add ™ the first time each name appears: Jellystone Park™, Yogi Bear™. No ™ on a possessive (“Yogi Bear’s”). Never plural (“Jellystone Parks”), never split across two lines.</li>
          <li>Characters never endorse anything, never get speech bubbles, and never appear with alcohol, smoking, weapons or anything unsafe.</li>
          <li>Legal line, where needed: <code className="legal">{legalLine()}</code> The number at the end changes to (s27) on January 1, 2027.</li>
        </ul>
        <h3>What to show</h3>
        <ul>
          <li>Real park footage is the hero: kids mid-splash, families at the site, the attraction in use. Faces and motion, shot low or at eye level.</li>
          <li>No AI-made or AI-altered park shots, no empty pools or campsites, no heavy filters.</li>
          <li>No other brands or characters in frame: superhero shirts, sports logos, licensed toys.</li>
          <li>Talk to moms with kids 6 to 12 within about 3 hours’ drive. Water attractions first, then activities, then character moments.</li>
        </ul>
        <h3>Look (graphics)</h3>
        <ul>
          <li>Colours: Zion Blue #0596E8 for water, Green #71C265 for dates and codes, Sunshine #FBD53A for prices only, Yogi Red #D31145 for the one main button.</li>
          <li>Fonts: Luckiest Guy for headlines (all caps, two lines max), Barlow Condensed for subheads, Barlow for body. Four fonts at most.</li>
          <li>Hard black shadows down and to the right, never blurred. Feed posts 4:5 (1080 × 1350). Logo flat in a corner, never changed.</li>
          <li>Character art only from the franchise library, never redrawn, recoloured, AI-restyled or placed as if it’s really in the park.</li>
        </ul>
      </section>

      <section className="card">
        <h2>Good to know</h2>
        <ul>
          <li><b>On your phone:</b> it all works. Use the tabs above the board to switch columns, then tap a card. On a computer you can also drag cards.</li>
          <li><b>Nothing is lost:</b> every version, note and decision is kept in the card’s history. Posted cards are locked.</li>
          <li><b>Your AI:</b> under <Link href="/connect">Connect your AI</Link> you can link Claude, ChatGPT or another AI that supports connectors, then create requests, leave notes and read cards by chat. It can never do more than you can.</li>
          <li><b>Password:</b> click your name in the top bar to change it.</li>
          <li><b>Analytics:</b> the Analytics page shows every post’s views, likes, comments, shares and saves across all four platforms, the best days and times to post, and what’s working. A posted card also shows how it’s doing.</li>
          <li><b>Scheduled posts:</b> Greenlight marks them Posted by itself once Metricool publishes them. To change one, press <b>Unschedule</b> first.</li>
          <li><b>Music:</b> Metricool can only add songs Instagram allows for scheduling, and always from the start of the song. For a specific trending sound, use <b>Post it yourself</b>.</li>
        </ul>
      </section>
    </div>
  );
}
