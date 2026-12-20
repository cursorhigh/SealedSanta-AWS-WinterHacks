# Sealed Santa design brief

> **Process artifact:** this brief records the redesign research, copy rationale and visual
> direction. The shipped UI lives in `web/components/`, `web/app/globals.css` and `web/lib/ui.ts`;
> implementation steps below describe the historical process, not pending work.

Research + concept + copy + visual direction for the frontend redesign. Written for the
frontend implementation agent. No application code is changed by this document.

**Source of truth for facts:** `AGENTS.md`, `docs/PROTOCOL.md`, `docs/THREAT_MODEL.md`. Where
this brief and those documents disagree, they win and this brief should be corrected.

**Stack reality to respect:** Next.js App Router (server, not static export) on Amplify Hosting,
same-origin `/api/` BFF proxy, Tailwind CSS v4 (`@theme inline` in `web/app/globals.css`, no
`tailwind.config`), `next/font/google` only, inline SVG only, no UI library, no new runtime
dependencies. Copy in this brief is consumer-facing and must stay true to that stack.

---

## TL;DR for the implementation agent

1. Position: **"Even the host *can't peek.*"** Host runs the draw, plays too, and
   can't open anyone else's result through the app.
2. Visual world: **Genesis editorial paper-and-ink** (implemented in `web/app/globals.css`;
   supersedes the earlier "Sealed Letter" palette below): warm paper `#f2eee6`, near-black ink
   `#0c0b10`, one vermilion `#e23b27` accent, fine vertical hairline grid, 2px radii, huge tight
   Bricolage Grotesque display type, Instrument Serif italic accent words, Geist Mono metadata,
   pill CTAs with clean inline arrows and a stamped envelope emblem. Copy/IA in this brief still
   applies; delete/replace legacy evergreen/brass/Fraunces token references when implementing.
3. Home: hero + envelope artifact, trust strip, 3 steps, auth card, collapsed "How your privacy
   works". Delete the 5-step crypto essay and the server visibility panel.
4. Room: open = invite slip (host), passphrase, wishlist, members, "Run the draw". Drawn = "Your
   match" card first, then a collapsed "Someone dropped out?" for the host. No version numbers,
   no "keys", no "envelope", no "preferences", no "API" or "Cognito" in consumer copy.
5. Copy: sections 2.1 to 2.9 are verbatim-ready. Visual tokens and component recipes: section 4.
   Ship P0 list in section 6 first.

---

## 0. The problem in one paragraph

The current UI reads like engineering documentation wrapped in cards. Every screen explains how
the cryptography works, exposes implementation nouns (`keys`, `envelope`, `version`, `preferences`,
`API`, `Cognito`, `UTF-8 bytes`) and stacks six to ten bordered cards of near-equal weight.
A visitor cannot tell what the product is, what to do first, or what the host can and cannot see.
The fix is a product-concept upgrade and an editorial redesign, not a restyle: one idea
("the host can't spoil it"), one visual world ("a sealed letter on a dark desk"), one obvious
next action per state, and plain copy with the technical depth tucked behind one disclosure.

---

## 1. Product concept upgrade

### 1.1 Positioning

| Item | Recommendation |
| --- | --- |
| Tagline (hero) | **Even the host _can't peek._ ** (italic on "can't peek") |
| Brand one-liner | Secret Santa, properly sealed. |
| Elevator pitch | Sealed Santa runs a gift exchange where each person opens only their own match in their browser. The host starts the exchange and runs the draw, but can't read anyone else's wishlist or result through the app. Matches and wishlists stay encrypted, and your passphrase never leaves your device. |
| Core promise | You get one name and one wishlist. Nobody else's, not even the person running the draw. |
| Category | Gift-exchange organizer, not a wishlist registry, not a Christmas shop. |

Why this positioning works: in the competitive set, "private reveal for participants" is standard,
but host visibility is a setting (Elfster lets organizers unhide assignments; DrawNames shows the
organizer the full draw after the celebration date). Sealed Santa's only genuinely different fact
is that the host runs the draw without getting an admin view, because results are sealed to each
giver's key. Lead with that, and stop leading with the architecture.

### 1.2 What we can say, and where the line is

| Say this | Why it is true (see THREAT_MODEL.md) | Do not escalate it to |
| --- | --- | --- |
| "The host runs the draw but can't open anyone else's result." | The API never returns another member's envelope or key; the organizer has no KMS decrypt permission; the organizer uses the same app. | "Nobody can ever see." An AWS administrator or anyone who can change Lambda/IAM/KMS code can. |
| "Matches and wishlists stay encrypted." | KMS encryption at rest with room/member encryption context; DynamoDB stores ciphertext. | "End-to-end encrypted wishlists." Wishlists are decrypted by the draw Lambda in memory. |
| "Your passphrase never leaves your browser." | PBKDF2 + AES-GCM wrapping happens in the browser; passphrase is never sent or stored. | "We can't read your data." The draw Lambda sees plaintext in memory for the duration of the request. |
| "The draw runs on AWS for a few seconds and never stores or logs readable names or wishlists." | Lambda decrypts preferences in memory, computes the draw, seals envelopes, persists ciphertext only; the Amplify-hosted Next.js server forwards API calls in memory without storing them. | "Zero knowledge." |
| "If you forget your passphrase, no one can open your result for you." | No escrow, no reset, organizer cannot recover it. | "You'll never lose access" or any hint of a reset flow. |
| "Removing someone after the draw re-matches a few people at random." | `k = 3` default, widening if needed; probabilistic privacy. | "Removing someone keeps who they had secret." Roughly 1 in 3 chance the dropout's giver gets the same receiver when all matchings are valid. |

### 1.3 Target user and jobs to be done

Primary audience: a busy organizer of 4 to 20 people (team at work, friends, extended family)
running an online exchange in December. Secondary: invitees on a phone, opening a link from
WhatsApp or email, many of whom do not care how it works and will not read a paragraph.

| Role | Job to be done | What they fear | UI implication |
| --- | --- | --- | --- |
| Host | Run a fair exchange for my group without becoming the person who knows everything. | Being suspected of rigging or peeking; chasing people; couples or a boss drawing each other; a dropout spoiling it. | Host controls are visibly separated ("Host only"), the draw is one button with a clear readiness check, exclusions are easy to set privately. |
| Participant | Find out who I'm buying for and what they'd like, quickly. | Signing up for something complicated; the whole group reading my wishlist; forgetting a passphrase. | Invite link lands on a one-field join; passphrase card explains the one unrecoverable rule in two sentences; wishlist clearly says "only your Santa sees it". |
| Participant (returning) | Open the exchange again later and see my match. | Losing my result; not knowing whether something changed. | Same account + link; one unlock action; "Updated, open again" only when the room changed. |
| Host (after draw) | Handle someone dropping out without giving away who they had. | Causing a leak; breaking the exchange. | Remove lives inside a disclosure; confirmation states consequences; no probability math in the main flow. |

### 1.4 Simplified journey (what the user actually does)

Marketing version, three steps: **Start an exchange -> Everyone adds a wishlist -> Run the draw.**

Product version, five steps:

1. Host creates the exchange (name, optional budget, own name), then copies the invite link.
2. Everyone opens the link, signs in or creates an account, and picks a display name.
3. Each person sets a passphrase (locks their result) and adds a wishlist plus anyone they'd
   rather not be paired with.
4. When everyone has a passphrase, the host runs the draw. Joining and editing close.
5. Each person opens the exchange and unlocks only their own match, in their browser.

Not in the product (do not imply these in copy): reminders, chat or anonymous questions, product
links or price tracking, gift claiming, anonymous or account-free joining, host transfer, exporting
or sharing results.

### 1.5 Competitive and research notes

Research date: December 2026. Product details below come from company pages and 2026 comparison
articles; verify before citing externally. Do not copy competitor wording or assets.

| Product | Join model | Who can see matches | What to borrow (principle) | Where Sealed Santa differs |
| --- | --- | --- | --- | --- |
| DrawNames | Organizer invites; participants draw from a link; no account on the app | Organizer sees the full draw after the celebration date | "How it works" in three steps; "who shouldn't draw whom" wording; wishlist framing | The host never gets the map, not even after the exchange. |
| Elfster | Accounts, email invites, RSVPs, exclusions, wishlists, anonymous messages | Organizer can unhide assignments; ads | "Each participant sees only their own match" as plain copy; clear setup checklist | The host cannot unhide anything, and there are no ads or add-ons. |
| Giftster | Family wishlist registry; account required | Organizer included cannot see the draw | "Not even the organizer" as a headline promise; wishlist visibility wording | Focused one-time exchange; no year-round registry. |
| GiftCrew, Wishpile, secret.gift, AllBack, small indie apps | Often no-account links; organizer secrecy is becoming table stakes | Claim "organizer can't see" | Single share link and low-friction join; envelope/sealed reveal metaphors | Accounts are required here, so never claim "no sign-up". Differentiate on *enforced by keys*, not a promise. |
| Partiful, Luma | Invite links, RSVP flows | Event host sees guests | Copy-link block with unmistakable states; invitee landing clarity | Room link plus per-person passphrase gate. |

Recurring user pain points from community threads (r/iosapps, r/SideProject, r/christmas, r/Gifts):
the host peeking or being accused of rigging; "wait, who has me?" chaos in the group chat;
account fatigue; group-visible wishlists spoiling the surprise; dropouts after the draw. Sealed
Santa answers the first, fourth and fifth directly; the second is a reason to keep the invite
link and join flow dead simple.

---

## 2. Content and UX copy plan

All strings below are recommended verbatim copy unless marked as a note. `{braces}` are
placeholders. Ellipsis is written as `...` in code strings for consistency with the existing code.

### 2.1 Voice, tone and mechanics

- Voice: warm, plain, quietly confident. Like a well-mannered stationery brand, not a hype
  startup and not a greeting card.
- Reading level: grade 6 to 8. Sentences average 12 words; no consumer sentence over 20 words.
  Paragraphs on consumer surfaces are one or two sentences. Reserve long-form for the nested
  fine print.
- Person: address the reader as "you". Use "we" only for things Sealed Santa does. Never say
  "the system", "the platform", "the user".
- Mechanics: sentence case for headings, labels and buttons. Contractions are fine. Numerals for
  numbers. No emoji. No exclamation marks. No ALL CAPS in source strings (style small-caps
  eyebrows with CSS). No Oxford-comma debates: keep it simple.
- Buttons are verb plus object: "Create exchange", "Save passphrase", "Open my match". Never
  "Submit", "Continue", "OK".
- Errors: calm, no blame, no jokes, no vendor names or codes. Say what happened and the next step.
- Privacy copy: matter-of-fact, never fear-based. No scare statistics, no "hackers", no
  "military-grade".
- Magic words to prefer: host, exchange, passphrase, wishlist, match, invite link, sealed, unlock.
- Words to retire from consumer-facing UI: keys, keypair, keys saved, envelope, version,
  preferences, exclusions, ciphertext, API, Cognito, UTF-8 bytes, Lambda, KMS, RSA, PBKDF2,
  draw version, dropped, repaired, room (prefer "exchange"; "room" stays in URLs and code).

### 2.2 Terminology map (consumer string replacements)

| Current string or concept | Consumer term | Notes |
| --- | --- | --- |
| Organizer | **Host** | "Host only" badge; "You're the host" on create. |
| Room / create a room / join a room | **Exchange** | "Create exchange", "Join exchange". URLs and backend keep `room`. |
| Your keys / keys saved / generate and save keys | **Passphrase / Passphrase set / Save passphrase** | Title-carded cards become "Set your passphrase". |
| Preferences / wishlist and exclusions | **Wishlist** + **"Rather not be paired with someone?"** | Plural "preferences" disappears. |
| Envelope / sealed result | **Your match / sealed result** | "Envelope version" is removed from UI. |
| Version N (badge, metadata, notices) | Removed from consumer UI | Keep the `version` logic for staleness. Show only "Updated, open again" when room version changed. |
| Drop / dropout / repair | **Remove / re-match** | "Someone dropped out? Remove a member". |
| Share link | **Invite link** | Both "Copy invite link" and field label. |
| Confirmation code (Cognito) | **Confirmation code** | Never mention Cognito. |
| Test environment jargon | Preview copy | See 2.8. |

### 2.3 Home page copy

**Signed out**

| Slot | Copy |
| --- | --- |
| Meta title | Sealed Santa: Even the host can't peek |
| Meta description | Set up a gift exchange in two minutes. Everyone adds a wishlist and unlocks only their own match in the browser. The host runs the draw without seeing who drew whom. |
| Header | Wordmark "Sealed Santa" with small wax seal mark. Right side: "Sign in" text link anchored to `#start`. No tagline in the header. |
| Hero eyebrow | SECRET SANTA, PROPERLY SEALED (styled small caps) |
| H1 | Even the host *can't peek.* (italic on "can't peek") |
| Hero sub | Set up a gift exchange in two minutes. Everyone adds a wishlist, the host runs the draw, and each person unlocks only their own match, right in their browser. |
| Primary CTA | Start a gift exchange (focuses the auth card in "Create account" mode and scrolls to it) |
| Secondary CTA | I have an invite link (scrolls to the auth card with hint: "Sign in or create an account, then open the link your host sent you.") |
| Micro line under CTAs | No app to install. Works on any phone or laptop. |
| Hero artifact labels (decorative, aria-hidden) | "Sealed for you" on the wax seal; "Open when the draw is done" on the envelope card |
| Trust strip item 1 | The host runs the draw, but can't open anyone else's result. |
| Trust strip item 2 | Matches and wishlists stay encrypted. |
| Trust strip item 3 | Your passphrase never leaves your browser. |
| Steps heading | How it works |
| Step 01 | **Start an exchange.** Name it, set a budget if you like, and send the invite link. |
| Step 02 | **Everyone adds a wishlist.** They also set a passphrase to lock their result, and can skip anyone they'd rather not be paired with. |
| Step 03 | **Run the draw.** Each person unlocks just their own match: a name, a wishlist and a budget. |
| Invite band heading | Got an invite link? |
| Invite band body | Open the link your host sent you, sign in or create an account, and pick the name your group knows you by. |
| Invite band small | You can join until the host runs the draw. |
| Auth section heading | Start or join an exchange |
| Privacy disclosure | See 2.6. |
| Footer | "Sealed Santa. Built for WeMakeDevs x AWS Winter Hacks." plus a "How your privacy works" anchor. Remove "Only ciphertext is stored on the server" from the footer. |

**Signed in**

| Slot | Copy |
| --- | --- |
| Header account | Right side: "Signed in as {email}" (truncated on small screens) plus "Sign out" text button. Remove the separate "Signed in as" banner elsewhere on home. |
| H1 | Start a gift exchange |
| Sub | Create an exchange and invite your group. You'll set your passphrase and wishlist inside. |
| Create card title | New exchange |
| Create card intro | You'll be the host and you'll play too. You just won't see anyone else's match. |
| Exchange name label / placeholder / hint | "Exchange name" / "Team Secret Santa" / "What your group will call it." |
| Budget label / placeholder / hint | "Budget (optional)" / "e.g. $25 or ₹1,000" / "Shown with every wishlist to help people shop. Leave blank if there's no limit." |
| Your name label / placeholder / hint | "Your name" / "e.g. Priya" / "This is what the others see on their match." |
| Create button | Create exchange (busy: Creating your exchange...) |
| Join disclosure summary | Have an invite link? Join an exchange |
| Join intro | Paste the link your host sent you. |
| Invite link label / placeholder / hint | "Invite link" / "https://.../room?id=..." / "The full link works best. You can also paste just the code." |
| Your name label / hint (join) | "Your name" / "This is what the others see on their match." |
| Join button | Join exchange (busy: Joining...) |

Do not show the "How it works" steps again when signed in. Do not show both create and join as
equal side-by-side forms: creating is primary; joining is a disclosure that expands.

### 2.4 Auth panel copy

| Mode | Slot | Copy |
| --- | --- | --- |
| Tabs | Both | Sign in \| Create account |
| Sign in | Heading | Welcome back |
| Sign in | Intro (home) | Sign in to start or open an exchange. |
| Sign in | Intro (invite link) | Sign in to join this exchange. |
| Sign in | Button | Sign in (busy: Signing in...) |
| Create account | Heading | Create your account |
| Create account | Intro | One account for every exchange you join. |
| Create account | Password hint | At least 8 characters, with upper and lower case letters and a number. |
| Create account | Button | Create account (busy: Creating your account...) |
| Confirm | Heading | Check your email |
| Confirm | Body | We sent a code to {email}. Enter it below to finish creating your account. |
| Confirm | Label / hint | "Confirmation code" / "Paste the code from the email. It can take a minute to arrive." |
| Confirm | Buttons | Verify email (busy: Verifying...) \| Send a new code \| Use a different email (switches back to sign in) |
| Confirm | Code sent notice | A new code is on its way to {email}. |
| Confirm | Code confirmed notice | Email confirmed. Sign in with your new password. |
| Both | Labels | Email, Password. Placeholder for email: "you@example.com" (example only, never the label). |
| Both | Existing-account hint | On the sign-up tab: "Already have an account? Sign in." |

Keep the email value when switching tabs; clear password and code only. Remove any sentence that
mentions Cognito or the password policy by name.

### 2.5 Room (exchange) page copy by state

**Entry states**

| State | Copy |
| --- | --- |
| Loading | Visible status text "Opening your exchange..." with a hairline skeleton, wrapped in `role="status"`. |
| Signed out on an invite link | H1 "You're invited to an exchange". Sub "Sign in or create an account to join. Use the same email when you come back." Show AuthPanel below (default tab: Sign in). Link "Go to home". |
| Missing room code | H1 "This invite link is incomplete". Body "It's missing the exchange code. Ask your host to send the full link again." Link "Go to home". |
| Invalid room code | H1 "This invite link doesn't work". Body "Check that you copied the whole link, or ask your host to resend it." Link "Go to home". |
| Load error | H1 "We couldn't open this exchange". Notice with the mapped error. Buttons "Try again" and link "Go to home". |
| Preview (unconfigured) | H1 "This is a preview copy". Body "Sealed Santa isn't connected to sign-in and its backend here, so exchanges are switched off." Nested disclosure "Setup details": "Set NEXT_PUBLIC_USER_POOL_ID and NEXT_PUBLIC_CLIENT_ID for the browser, and SEALED_SANTA_API_URL on the server. See docs/DEPLOY.md." |
| Removed | H1 "You've been removed from this exchange". Body "The host removed you, so this exchange and your result are no longer available to you. If you think that's a mistake, talk to your host." Link "Go to home". |

**Join panel (signed in, not yet a member)**

| Slot | Copy |
| --- | --- |
| H1 | Join this exchange |
| Sub | You're signed in as {email}. Pick the name your group will see. |
| Label / hint | "Your name" / "This is what the others see on their match." |
| Button | Join exchange (busy: Joining...) |
| Note | You can join until the host runs the draw. |

**Header (open and drawn)**

| Slot | Copy |
| --- | --- |
| Kicker | EXCHANGE (or YOU'RE HOSTING when the viewer is the host) |
| H1 | {exchange name} |
| Meta line (open) | "{n} people · Open until the draw" plus " · Budget: {budget}" when set. Omit budget when empty. |
| Meta line (drawn) | "{n} people · Drawn" plus budget when set. |
| Invite slip (host only, open) | Label "Invite link". Hint "Send this to everyone you want in. Anyone with the link and an account can join while the exchange is open." Button "Copy invite link" then "Copy again". Live region: "Link copied." or "Couldn't copy automatically. The link is selected, so copy it with your keyboard." |
| Invite slip (not host) | Hidden. Participants do not need it. |
| Invite slip (drawn) | Hidden; a muted line under the meta reads "Invite link closed." |

**Open state, host or participant, in this order**

| Component | Copy |
| --- | --- |
| Passphrase card (not set), kicker | STEP 1 |
| Passphrase card title | Set your passphrase |
| Passphrase card body | Your passphrase locks your result to you. It never leaves this browser, and we can't reset it. |
| Passphrase warning callout | **Save it somewhere safe.** If you forget it, no one can open your match for you, not even the host. |
| Passphrase labels | "Passphrase" / "Confirm passphrase" |
| Passphrase hint | 12 characters or more is safer. A short sentence or a password-manager passphrase works well. |
| Short passphrase nudge | A little short. It'll work, but longer is safer. |
| Passphrase button | Save passphrase (busy: Locking your result...) with muted side note "This takes a moment." |
| Passphrase success notice | You're locked in. After the draw, open your match here. We'll ask for your passphrase again if you reload. |
| Passphrase card (set) title | Passphrase set |
| Passphrase card (set) body | Your result is locked to your passphrase. |
| Change disclosure summary | Change passphrase |
| Change disclosure body | You can change it until the draw. A new passphrase replaces the old one. Button "Set a new passphrase". |
| Wishlist card kicker | STEP 2 · OPTIONAL |
| Wishlist card title | Add a wishlist |
| Wishlist card body | Only the person who draws you will see it, after they unlock their match. |
| Wishlist label / placeholder | "What would you like?" / "Books, coffee, cosy socks... sizes and colours help too." |
| Wishlist hint | A few ideas beat a long list. Leave it empty if you'd rather be surprised. |
| Wishlist counter | "{remaining} characters left" using `tabular-nums`; turns danger at 0. Hide byte math. |
| Wishlist saved-already notice | Your wishlist is saved. For privacy we don't show it again, but you can replace it until the draw. (Shown when `hasPreferences` is true and the form is empty.) |
| Exclusions disclosure summary | Rather not be paired with someone? (or "Skipping {n} person/people" when set) |
| Exclusions helper | Pick anyone you'd rather not be paired with. It works both ways: neither of you will draw the other. Nobody is told who you picked. |
| Exclusions empty | No one else has joined yet. |
| Exclusions at limit | That's the most you can pick. Uncheck someone to choose another. |
| Wishlist button | Save wishlist (busy: Saving...) |
| Wishlist saved notice | Saved. Only your Santa will see it. (If empty: "Saved. You haven't added a wishlist, so your Santa will see 'No wishlist added'.") |
| Members heading | Who's in, with "{n} joined" (not "4 of 30"). |
| Member row | Name, small "You" and "Host" labels, one status chip on the right. Chips: "Ready" (passphrase set) or "Setting up" (no passphrase yet). Do not show a wishlist badge; a wishlist is optional. |
| Members empty (one member) | It's just you so far. Copy the invite link and send it to your group. (Host only; link scrolls to the invite slip.) |

**Host controls, open**

| Slot | Copy |
| --- | --- |
| Kicker / title | HOST ONLY / Run the draw |
| Body | Everyone gets one name: no one draws themselves, and the pairs you skip are respected. You'll open your own match like everyone else. |
| Blocked, one member | You need at least one more person before you can run the draw. |
| Blocked, missing passphrases | Waiting on a passphrase from {names}. |
| Ready helper | Everyone's ready. Running the draw closes the exchange: no one else can join, and wishlists lock. |
| Two-member note | With two people, there's only one possible swap. |
| Button | Run the draw |
| Confirm title | Run the draw now? |
| Confirm body | No one else can join, and wishlists can't change. Each person will see only their own match. |
| Confirm buttons | Run the draw (busy: Running the draw...) / Not yet |
| Success notice | The draw is done. Everyone can open their match now. |

**Host controls, drawn (inside a disclosure: "Someone dropped out? Remove a member")**

| Slot | Copy |
| --- | --- |
| Body | Remove anyone who can't take part. We'll re-match a few people at random so everyone left still has someone to buy for. Anyone whose match changes will see a new name when they open their result again. |
| Row button | Remove |
| Confirm title | Remove {name}? |
| Confirm body | They lose access right away. A few people will be re-matched, and everyone will need to open their match again to see the latest. This can't be undone. |
| Confirm buttons | Remove {name} (solid danger) / Keep {name} |
| Success notice | Removed {name}. Everyone will need to open their match again to see the latest. |
| Too few members | Removing someone needs at least three people in the exchange. |
| Self note | You can't remove yourself. |

**Drawn state layout lines**

| Slot | Copy |
| --- | --- |
| Locked summary line (replaces the drawn passphrase and wishlist cards) | Your passphrase and wishlist are locked. Nothing else to do: open your match whenever you're ready. |

### 2.6 Result panel copy

| State | Slot | Copy |
| --- | --- | --- |
| Sealed | Kicker / title | YOUR RESULT / Your match |
| Sealed | Body | The draw is done. Enter your passphrase to see who you're buying for. |
| Sealed | Label / hint | "Passphrase" / "The one you set before the draw. It's checked on this device and never sent to us." |
| Sealed | Button | Open my match (busy: Opening...) |
| Unlocked in tab | Line | You're already unlocked in this tab. Buttons: "Open my match" / "Lock". |
| Unlock with key | Hint | Locking forgets the key in this tab. You can open your match again any time with your passphrase. |
| Wrong passphrase | Error | That passphrase didn't open your result. Check it and try again. If you've forgotten it, it can't be reset. |
| Passphrase ok, open failed | Error | Your passphrase worked, but we couldn't open your result. Try again in a moment. |
| No passphrase was set | Notice | You didn't set a passphrase before the draw, so there's no result to open. If you think that's a mistake, ask your host. |
| Revealed | Kicker | YOU'RE BUYING FOR |
| Revealed | Name | {receiverName} in the display face, largest text on the page. |
| Revealed | Wishlist heading + empty | "Their wishlist" / "They didn't add a wishlist, so go with something small and thoughtful." |
| Revealed | Budget | "Budget" + value, or "No budget set". No version row. |
| Revealed | Hint + button | "Only you can see this. Keep it to yourself until the exchange." / "Lock and hide" |
| Room changed after opening | Notice | This exchange changed after you opened your match. Open it again to make sure this is still your match. (No version numbers.) |
| Room changed, match unchanged | Line | Nothing changed for you when the exchange was updated. You're still buying for {name}. |
| Busy label for re-open with unlocked key | Opening my match... |

There is no "share my result" button. Sharing results is out of scope and a share affordance
would undercut the product promise. The only share control is the host's invite link.

### 2.7 Invite link, privacy disclosure and share controls

**Invite slip** (host only, open): dashed-hairline ticket styled with label "Invite link", read-only
URL field (`spellCheck={false}`, selects on focus), primary button "Copy invite link" that becomes
"Copy again", hint as in 2.5, and a polite live region for copied or failed. Do not show a second
copy of the link in the Join form, the footer or the members list.

**"How your privacy works" disclosure** (bottom of home and room; a single `<details>`; the only
place privacy depth lives on a page):

Summary: `How your privacy works`

Lead (first line inside): `Sealed Santa is built so the host can play without seeing anyone else's hand.`

Two short columns on desktop, stacked on mobile:

*Kept sealed*
- Matches and wishlists stay encrypted. Our database keeps scrambled data, not readable names.
- Your result is sealed to your passphrase and opens in your browser. Our servers can't unlock it for you.
- The host runs the draw, but can't open anyone else's result or read anyone else's wishlist through Sealed Santa.

*Good to know*
- The draw runs on AWS and takes a few seconds. During the draw, and any re-match, the service can see names and wishlists in memory. It never stores or logs them in readable form.
- People with admin access to our AWS account can access the service's data. We trust AWS and the code we deployed.
- There's no passphrase reset. If you forget it, your result is gone.
- If the host removes someone after the draw, a few people are re-matched at random. That usually hides who the removed person had, but the person who drew them can still guess some of the time.
- An invite link works like a key: anyone who has it and an account can join until the draw.

Nested disclosure `The technical details` (14px, muted, four short bullets, max 65ch):
- Each browser generates an RSA-2048 key pair. Your private key is encrypted with your passphrase (PBKDF2-SHA256, 600,000 iterations, AES-256-GCM) before upload. The passphrase is never sent or stored.
- Wishlists, skip lists and the assignment map are encrypted with AWS KMS and stored only as ciphertext. Only the draw and re-match Lambda roles can decrypt.
- During the draw, a Lambda decrypts preferences in memory, computes the assignment, and seals one result per giver to that giver's public key. The API never returns another member's result, and the host's account has no KMS decrypt permission.
- API calls pass through the Next.js server on AWS Amplify, which forwards them with your sign-in token. It sees request and response bodies in memory, including a wishlist while it is being saved, but never your passphrase or unlocked key.
- Not hidden: exchange name, budget, member names, join times, status and approximate ciphertext sizes.

### 2.8 Error, empty, loading and preview copy

**Mapped API/auth errors** (replace strings in `web/lib/api.ts` and `web/lib/auth.ts` at the same
time as the components, keeping the same error codes):

| Situation | Consumer message |
| --- | --- |
| Session rejected | Your session has expired. Sign in again to continue. |
| No access to exchange (non-join path) | You don't have access to this exchange. |
| Network failure | We couldn't reach Sealed Santa. Check your connection and try again. |
| Bad or unreadable server response | Something went wrong on our side. Try again in a moment. |
| Unknown error | Something went wrong. Try again. |
| Exchange already drawn (join) | This exchange has already been drawn, so no one else can join. |
| Exchange full (join) | This exchange is full. |
| Wrong email or password | That email and password don't match. Try again. |
| Email not confirmed | Confirm your email first. We sent you a code. |
| Account already exists | You already have an account with this email. Sign in instead. |
| Code incorrect | That code isn't right. Check the email and try again. |
| Code expired | That code has expired. Send a new one. |
| Rate limited | Too many tries. Wait a few minutes, then try again. |
| Password rejected by policy | Use at least 8 characters, with upper and lower case letters and a number. |
| Account needs admin reset | This account needs a password reset. Contact whoever runs this copy of Sealed Santa. |
| Not configured (if it ever surfaces) | Sign-in isn't available in this preview. |

**Empty and loading states**

- Loading (home auth check): "Checking your session..." as a status line, no card chrome needed.
- Members with one person: see 2.5.
- Wishlist empty at reveal: see 2.6.
- Exclusions with no other members: "No one else has joined yet."
- Copy failed: focus and select the field, live region says "Couldn't copy automatically. The link is selected, so copy it with your keyboard."
- Inline confirmations never use `window.confirm`; keep the inline panel pattern with focus moved into it.

### 2.9 Phrasing to avoid, and why

| Avoid | Why | Use instead |
| --- | --- | --- |
| Zero knowledge, nobody can ever see, 100% private, impossible to see | Overclaims: AWS admins and deployers can access data. | "The host can't open anyone else's result through Sealed Santa." |
| End-to-end encrypted wishlists | False: wishlists are KMS-encrypted at rest and the draw Lambda reads them in memory. | "Wishlists are encrypted before they're stored." |
| Anonymous, private room, invite-only | Accounts use real emails, names are visible to members, and the link is a bearer capability. | "Share the link with people you trust. It stops working at the draw." |
| Military-grade, bank-level, unhackable, 100% secure | Unverifiable cliché and sets up a trust fall when a judge probes. | Name the concrete property or omit. |
| We can't see your data | The draw Lambda sees plaintext in memory. | "We never store or log readable wishlists or matches." |
| Your wishlist is only ever read by your Santa | The service reads it during the draw. | "Only your Santa sees it in their result." |
| Forget your passphrase? Reset it / we'll email you a link | No recovery exists. | "No one can reset it. Save it somewhere safe." |
| Keys, keypair, envelope, ciphertext, version, preferences, exclusions, API, Cognito, UTF-8 bytes, Lambda, KMS, RSA, PBKDF2 | Implementation nouns make the product feel like a security demo. | Passphrase, match, wishlist, skip, invite link. |
| Dropout, repair, invalidated, removed from the room | Cold, internal vocabulary. | "Someone dropped out?", "re-match", "You've been removed from this exchange". |
| No sign-up, no account needed, free forever, reminders, chat, price tracking | Features we do not have. Category pages promise some of them; do not copy that. | State the real flow: account by email, link share, wishlist, draw, reveal. |
| Ho ho ho, jingle puns, emoji, exclamation marks | Undercuts a premium, calm brand; ages badly. | Warmth through tone and imagery only. |

---

## 3. Information architecture and flow

### 3.1 Global frame

- **Header** (all pages): paper ground, 1px bottom hairline, 64px tall, max width 72rem.
  Left: wax seal mark + "Sealed Santa" wordmark. Right: signed out shows a single "Sign in" link to
  `/#start`; signed in shows "Signed in as {email}" (truncated, hidden below `sm`) and "Sign out".
  No tagline in the header. Account controls live here once, not repeated in page bodies.
- **Footer** (all pages): evergreen-deep band, paper text, wordmark, one line "Built for WeMakeDevs
  x AWS Winter Hacks", and "How your privacy works" anchor. Two short lines, no legal wall.
- **Widths:** home max-w-6xl, room max-w-2xl (42rem), reading copy capped at 65ch. Side padding
  20px mobile, 32px desktop.
- **Two page templates only:** Home (Persuade until signed in; a light launcher once signed in)
  and Exchange room (Operate: one job per state). Do not add extra routes for this hackathon.

### 3.2 Home page structure

**Signed out, in visual order**

1. Header.
2. Hero, above the fold, two columns on `lg` (copy 7/12, envelope artifact 5/12):
   eyebrow, H1 (three lines max), sub, two CTAs, micro line. On mobile, copy first, artifact
   shrinks to a compact card below the CTAs.
3. Trust strip: three items across on desktop, hairline top and bottom, no boxes, no icons.
4. "How it works": three numbered editorial columns (01 / 02 / 03) with top hairlines. No card.
5. "Got an invite link?" band: two lines of copy and a light link-style button "Sign in to join"
   that scrolls to `#start`.
6. `#start` "Start or join an exchange": AuthPanel card (tabs Sign in / Create account),
   optionally with a narrow left column repeating "Create an account and you can start an
   exchange or join one." The hero primary CTA sets the panel to Create account and moves focus
   to Email. The hero secondary CTA sets a helper line above the panel: "Got your invite link?
   Sign in or create an account, then open the link." and keeps the Sign in tab.
7. "How your privacy works" collapsed `<details>`.
8. Footer.

Progressive disclosure on home: only the privacy disclosure is collapsed. Everything else is
short enough to be visible.

**Signed in, in visual order**

1. Header with account controls.
2. "Start a gift exchange" heading and one-line sub.
3. "New exchange" card (three fields, one button).
4. "Have an invite link? Join an exchange" collapsed disclosure with the two-field join form.
5. "How your privacy works" collapsed disclosure.
6. Footer.

Remove from home: the five-step crypto "How it works" essay, the "Server visibility" card, the
duplicated "Signed in as" banner, and any env-var messaging outside the preview state.

### 3.3 Room page structure

**Open state, in priority order**

1. Room header (kicker, name, meta line) and, for the host only, the invite slip directly beneath
   it. Sharing is the host's first job after creating; putting it at the top makes the next action
   obvious.
2. Host-only readiness bar when everyone is ready: a one-line callout "Everyone's ready. Run the
   draw." that anchors to the host controls. Hidden while anyone is missing a passphrase.
3. Passphrase card (Step 1). If not set, expanded. If set, a compact "Passphrase set" card with
   the "Change passphrase" disclosure.
4. Wishlist card (Step 2, optional). Exclusions collapsed inside it.
5. "Who's in" members list with one status chip per member.
6. Host controls "Run the draw" card (host only). Sits after the list it depends on.
7. "How your privacy works" disclosure.
8. Footer.

**Drawn state, in priority order**

1. Room header with meta "Drawn" and muted "Invite link closed" line.
2. Result panel "Your match": sealed, unlocked in tab, or revealed. This is the page's hero.
3. Host controls: collapsed disclosure "Someone dropped out? Remove a member" (host only).
4. "Who's in" members list (names only, no status chips).
5. One muted line: "Your passphrase and wishlist are locked. Nothing else to do: open your match
   whenever you're ready."
6. "How your privacy works" disclosure.
7. Footer.

Remove from the drawn state: the separate drawn "Your keys" and "Wishlist and exclusions" cards,
version badges, envelope-version notices and the server visibility card.

### 3.4 Flows

**Host creates and shares.** Signed-out home -> "Start a gift exchange" -> Create account (email,
password, code) -> signed-in home focused on the "New exchange" form -> create -> room page (open)
with invite slip at top -> host sets passphrase and wishlist while invitees join -> host returns via
the same invite link and signs in -> clicks "Run the draw" -> confirms -> result panel appears
immediately ("Your match").

**Invitee joins.** Opens `/room?id=...` -> signed out: "You're invited to an exchange" + auth
panel -> signs in or creates account -> if not a member: "Join this exchange" with one name field
-> joins -> room page (open) with Step 1 passphrase and Step 2 wishlist, no invite slip and no
host controls. If the exchange is already drawn or full, the join error is shown on the same card
with "Go to home".

**Member returns later.** Opens the same invite link from chat or email -> signs in with the same
email -> room loads directly (already a member) -> if drawn, "Your match" is the first thing on
the page -> enters passphrase -> sees match. If they had bookmarked only the home page, the
signed-in home shows create and join; there is no exchange list (the link is the bookmark). Do not
add a "My exchanges" list in this pass; it does not exist in the API.

**Someone drops out.** Host opens the drawn room -> "Someone dropped out? Remove a member" ->
picks a name -> inline confirm -> removes -> success notice. Everyone's result is hidden with
"This exchange changed after you opened your match. Open it again..." because the room version
bumped; they re-open and see either the same or a new name, with the "Nothing changed for you..."
line when unchanged.

---

## 4. Visual design direction

### 4.1 The direction: "Sealed Letter"

**One line:** a private letter on thick cotton paper, sealed in oxblood wax, opened on a dark
evergreen desk. Upscale stationery and editorial print, not a Christmas website.

**The rut we are avoiding**

- AI-slop SaaS: dark purple or blue gradient mesh, glassmorphism cards, glowing borders, stock
  isometric art, a centred hero with three equal feature cards below.
- Clip-art Christmas: Santa hats, reindeer, snowflakes, candy canes, tree icons, red/green glitter,
  gold script fonts, tinsel.
- The current site's own rut: many identical rounded bordered cards, a cold gold accent everywhere,
  default serif fallbacks, long paragraphs, tiny uppercase eyebrows above every block.

**Why this world fits the mechanism.** The product is literally about sealing something so only
one person can open it. Stationery gives us the artifact (the sealed envelope), the action (wax
break on reveal) and a palette with real seasonal cues (pine evergreen, oxblood wax, paper,
brass rule) without a single holiday symbol. It also reads as a gift, which is the emotional job.

**Three rules that keep it premium**

1. Seasonal cues come from materials: pine green ink, oxblood wax, uncoated paper, a fine brass
   rule. No holiday illustrations and no literal Santa imagery.
2. One accent color for actions (wax red). Evergreen is structure and ink. Brass only for
   small-caps eyebrows, hairlines and the seal emboss. Never use all three at equal strength.
3. Edit like print: generous margins, hairline rules and numbered steps instead of boxes around
   every block. Cards are reserved for things you interact with (forms, result, disclosures with
   forms). The result card is the only "hero card" on the room page.

**Signature move:** the wax-sealed letter. A CSS/SVG envelope sits in the hero on an evergreen
plate; the same seal mark is the brand icon, the "sealed" state of the result card, and the moment
when a match is revealed (the seal settles and the content rises in). One motif, used at three
scales, no more.

**Mode split.** Home before sign-in is Persuade: the world may own the hero. The room is Operate:
the world contributes only type, palette, density and the one signature move. Standard controls,
no costume, no ruled ledger paper standing in for a form.

**Honest risk.** Editorial serif plus parchment can drift into "wedding invitation" or "coffee
roast" if the type gets too delicate or the copy gets flowery. Guard: Fraunces at semibold for
headings (not thin italic-only), Instrument Sans for every control, short plain sentences, and the
evergreen plate and wax red keeping the palette from going beige.

> **Implementation update:** the shipped UI uses the editorial paper-and-ink system recorded
> in `web/app/globals.css` and `web/lib/ui.ts`: paper `#f2eee6`, ink `#0c0b10`, vermilion
> `#e23b27`, paper-2 `#e9e4d9`, card `#f7f3ea`, danger `#a3201a`, mint `#6ee7b7`, Bricolage
> Grotesque + Instrument Serif + Geist Mono, grid hairlines, 2px panels and pill buttons. The
> palette/type tables below are kept as historical research from the earlier "Sealed Letter"
> pass; where they differ, `globals.css` and `web/lib/ui.ts` win.

### 4.2 Color tokens

Replace the tokens in `web/app/globals.css`. Contrast ratios in the table are computed against
the surfaces named; all text pairs meet WCAG AA, and field borders meet the 3:1 non-text minimum.

| Token | Hex | Role | Contrast notes |
| --- | --- | --- | --- |
| `--color-paper` | `#F4EEE1` | Page ground (warm parchment) | Ink on paper 12.9:1; muted on paper 5.7:1; wax on paper 7.3:1; brass on paper 5.4:1. |
| `--color-card` | `#FBF8F0` | Raised paper surfaces (cards, inputs, envelope) | Ink 14.1:1; muted 6.2:1; wax 7.9:1; brass 5.9:1. |
| `--color-ink` | `#1C2A22` | Primary text, dark near-green black | Use instead of pure black. |
| `--color-muted` | `#55605A` | Secondary text, hints, meta | 5.7:1 on paper, 6.2:1 on card, 5.3:1 on evergreen-soft. |
| `--color-evergreen` | `#143D2E` | Brand structure, primary ink headings, header/footer plate, focus on light | Paper on evergreen 10.5:1. |
| `--color-evergreen-deep` | `#0C2A20` | Footer band, hover on evergreen surfaces, text emphasis | Paper on it 13.3:1. |
| `--color-evergreen-soft` | `#E3EADF` | Success and "ready" tints, hover fill | Ink 12.2:1; evergreen 9.9:1. |
| `--color-wax` | `#8E2A24` | Action accent: primary buttons, links, active tab, focus ring, seal fill | Card on wax 7.9:1; white on wax 8.4:1. |
| `--color-wax-deep` | `#74201C` | Hover/active for wax buttons | Paper on it 9.2:1. |
| `--color-wax-soft` | `#F8E9E4` | Error tint, confirm-remove tint | Wax on it 7.1:1; evergreen on it 10.2:1. |
| `--color-brass` | `#7A5B22` | Small-caps eyebrows, ornamental rules, "Host only" kicker text | 5.4:1 on paper; 5.9:1 on card. Not for body text. |
| `--color-brass-soft` | `#F6EBD3` | Warning callout background | Use `--color-warning-ink` `#6B4A12` on it (6.8:1). |
| `--color-brass-bright` | `#D9B36A` | Decorative seal ring, focus ring on evergreen surfaces | 6.1:1 on evergreen. Never body text on paper. |
| `--color-line` | `#DDD3BE` | Decorative hairlines, card borders, dividers | Decorative only; not a control boundary. |
| `--color-field-line` | `#8F8268` | Input and checkbox borders, secondary button borders | 3.3:1 on paper, 3.6:1 on card. |
| `--color-danger` | `#9A2B2B` | Error text, destructive action text | 6.6:1 on paper; 6.5:1 on wax-soft. |
| `--color-danger-soft` | `#FBEAE7` | Error alert background | Danger 6.5:1. |

Rules: no gradients on text or buttons beyond the wax seal shading; no pure black; no purple,
blue, neon, or glitter gold; keep the page light (no dark mode, `color-scheme: light`).

```css
@theme inline {
  --color-paper: var(--paper);
  --color-card: var(--card);
  --color-ink: var(--ink);
  --color-muted: var(--muted);
  --color-evergreen: var(--evergreen);
  --color-evergreen-deep: var(--evergreen-deep);
  --color-evergreen-soft: var(--evergreen-soft);
  --color-wax: var(--wax);
  --color-wax-deep: var(--wax-deep);
  --color-wax-soft: var(--wax-soft);
  --color-brass: var(--brass);
  --color-brass-soft: var(--brass-soft);
  --color-brass-bright: var(--brass-bright);
  --color-warning-ink: var(--warning-ink);
  --color-line: var(--line);
  --color-field-line: var(--field-line);
  --color-danger: var(--danger);
  --color-danger-soft: var(--danger-soft);
  --font-sans: var(--font-instrument), ui-sans-serif, system-ui, sans-serif;
  --font-display: var(--font-fraunces), Georgia, "Times New Roman", serif;
}
```

Delete tokens that no longer exist (old `--cream`, `--parchment`, `--brass` accent usage as body
text, etc.) rather than leaving aliases behind.

### 4.3 Typography

Both faces are available in the installed Next.js font data and load at build time through
`next/font/google`, so there is no runtime font request and no layout shift.

| Role | Face | Settings |
| --- | --- | --- |
| Display (h1, h2, receiver name, room title, step numbers, wordmark) | **Fraunces** | Variable weight; use 500-600, italic for one emphasized phrase in the hero only. `SOFT` axis for warmth, `WONK` on. Optical sizing auto. |
| UI and body (paragraphs, labels, buttons, inputs, hints, alerts) | **Instrument Sans** | Variable weight; 400 body, 500 emphasis, 600 labels/buttons. Never lighter than 400. |
| Invite URL field only | System mono (`ui-monospace, SFMono-Regular, Menlo, monospace`) | `text-sm`, avoids loading a font for one field. |

`web/app/layout.tsx`:

```tsx
import { Fraunces, Instrument_Sans } from "next/font/google";

const fraunces = Fraunces({
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["SOFT", "WONK"],
  variable: "--font-fraunces",
  display: "swap",
});

const instrument = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-instrument",
  display: "swap",
});
```

Set both variables on `<html>`. Do not pass `opsz` in `axes` unless the build asks for it; Next
enables optical sizing for variable fonts that support it. Verify with `npm run build` in `web/`.

**Type scale** (mobile -> `sm`/`lg`). Use only these steps.

| Token | Size / line-height | Use |
| --- | --- | --- |
| `display-xl` | 40/44 -> 72/68 (`lg`) | Home H1 only. `tracking-[-0.02em]`, Fraunces 500-600. |
| `display-lg` | 32/36 -> 44/46 | Room title, "Run the draw now?" confirm, receiver name at `md`+ (48-56px is acceptable for the revealed name). |
| `display-md` | 24/30 | Section h2, card titles. |
| `display-sm` | 20/26 | Sub-card titles, step titles, disclosure title. |
| `lede` | 18/28 -> 20/30 | Hero sub, section leads. Max 55ch. |
| `body` | 16/26 | All body copy. Max 65ch. |
| `small` | 14/22 | Hints, alerts, badges, meta, fine print. Never body paragraphs below 14px. |
| `label` | 14/20, 600 | Form labels, buttons (buttons at 15px/600 are fine). |
| `eyebrow` | 12/16, 600, uppercase, `tracking-[0.14em]` | Brass small-caps kickers only. One per section maximum. |

Copy-writing constraint that goes with the scale: no consumer paragraph over three lines at
desktop width. If it wraps to four, cut it or move it to the disclosure.

### 4.4 Layout, grid, spacing, radii, borders, shadows

- **Grid:** 12 columns, gutter 24px mobile / 32px desktop, max-w-6xl (72rem). Room page is a
  single column at max-w-2xl (42rem), centered. Hero is 7/5; steps are 3-up at `md`; disclosure
  body is 2-up at `md`.
- **Spacing:** Tailwind 4px base. Section gaps: 64px mobile, 96px desktop (`py-16 sm:py-24`).
  Card padding: 24px mobile, 32px desktop. Stack between cards: 24px (`space-y-6`). Within a
  form: 20px between fields. Between label and input: 6px.
- **Radii:** `4px` for buttons, inputs, cards, alerts (`rounded`); `2px` for the result card and
  the invite slip; `9999px` only for status badges and the pill-shaped seal container. No
  `rounded-xl` or `rounded-2xl` on cards.
- **Borders:** cards use a 1px `line` border on `card` ground, flat. Dividers are 1px `line`.
  Inputs use `field-line` at rest, `evergreen` plus a soft ring on focus. Alerts use a 2px left
  rule with a tinted background. Do not put a border on everything: steps and the trust strip use
  hairlines and space, not boxes.
- **Shadows:** almost none. `--shadow-letter: 0 1px 0 rgba(28,42,34,0.04), 0 28px 48px -32px rgba(20,61,46,0.45)`
  is used only on the hero envelope and the result card. Buttons and cards have no shadow.
- **Background texture (CSS only):** paper grain on `body` from an inline SVG `feTurbulence`
  data URI at about 5% opacity plus a soft radial highlight at the top-left; no image files.

```css
body {
  background-color: var(--paper);
  background-image:
    radial-gradient(110% 70% at 12% 0%, #fbf7ec 0%, transparent 58%),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.11 0 0 0 0 0.16 0 0 0 0 0.12 0 0 0 0.05 0'/%3E%3C/filter%3E%3Crect width='180' height='180' filter='url(%23n)'/%3E%3C/svg%3E");
  background-attachment: fixed;
}
```

- **Icons (inline SVG only):** one family, 20px/24px, 1.5px stroke, round caps, `currentColor`,
  `aria-hidden="true"` when decorative. Needed: wax seal mark, copy, check, lock, unlock, chevron
  for disclosures. Add nothing else; no icon library.

### 4.5 Component specs

Recipes are Tailwind v4 utility sketches; adjust only within these tokens.

**Site header.** `border-b border-line bg-paper`; inner `mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8`.
Wordmark uses `font-display text-xl font-semibold tracking-[-0.01em] text-ink` with a 28px wax
seal mark to its left. Right side: `text-sm text-muted` account text plus a `text-sm font-medium
text-ink underline-offset-4 hover:underline` Sign out or Sign in control.

**Hero.** `pt-12 pb-16 sm:pt-20 sm:pb-24`, grid `lg:grid-cols-12 gap-10 items-center`.
Left `lg:col-span-7`: eyebrow in brass small caps; H1 `font-display text-[2.5rem] leading-[1.05] sm:text-6xl lg:text-7xl font-medium tracking-[-0.02em] text-evergreen` with the last words `<em className="italic">`; sub `mt-5 max-w-[34rem] text-lg leading-8 text-muted`; CTA row `mt-8 flex flex-col gap-3 sm:flex-row` (primary wax button, secondary evergreen outline); micro line `mt-4 text-sm text-muted`.
Right `lg:col-span-5`: feature the **sealed envelope artifact**:
- An evergreen-deep circle/rounded plate (about 420px, hidden or 240px on mobile) with a 1px
  `brass-bright/40` inner ring, centered in the column.
- Over it, rotated -3deg, a `card`-ground envelope about 340x216 with a 1px `line` border, 4px
  radius, `shadow-letter`. Flap drawn with `clip-path: polygon(0 0, 100% 0, 50% 60%)` in a slightly
  darker paper (`#F1E9D8`) with a hairline seam. Address lines: three short `line` rules and small
  caps text "Sealed for you" / "Open when the draw is done" in `muted`.
- A CSS/SVG wax seal (about 72px) overlapping the flap tip: radial shading from `#A8342C` to
  `#74201C`, an inner ring stroke in `#5E1714`, and a Fraunces italic "S" in `#F8E9E4`. Entire
  artifact `aria-hidden="true"`.
- Mobile: no plate, envelope scaled to about 260px wide and centered under the CTAs.

**Buttons.** Shared: `inline-flex min-h-11 items-center justify-center gap-2 rounded px-5 text-[15px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-55` (with an explicit reason shown in text next to disabled actions).
- Primary: `bg-wax text-card hover:bg-wax-deep focus-visible:outline-wax`. On evergreen bands,
  invert: `bg-paper text-evergreen-deep hover:bg-card focus-visible:outline-brass-bright`.
- Secondary: `border border-field-line bg-transparent text-evergreen-deep hover:bg-evergreen-soft focus-visible:outline-evergreen`.
- Text link: `text-wax underline decoration-wax/35 underline-offset-4 hover:decoration-wax rounded-sm focus-visible:outline-wax`.
- Destructive inline: `border border-danger/35 text-danger bg-transparent hover:bg-danger-soft`.
  Confirm step only: `bg-danger text-white hover:bg-[#7F2222]`.
- Full-width inside forms on mobile (`w-full sm:w-auto`).

**Fields.** Label `block text-sm font-semibold text-ink`. Optional tag: `ml-1 font-normal text-muted`. Control
`mt-1.5 block min-h-11 w-full rounded border border-field-line bg-white px-3.5 text-base text-ink placeholder:text-muted/75 focus:border-evergreen focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-evergreen disabled:bg-paper disabled:text-muted`.
Textarea `min-h-36 resize-y leading-7`. Hint `mt-1.5 text-sm leading-[1.55] text-muted`.
Inline error `mt-1.5 text-sm font-medium text-danger` with `aria-invalid` and a linked
`aria-describedby`. Checkbox rows are 44px minimum clickable labels with a 20px box.

**Cards.** Standard: `rounded border border-line bg-card p-6 sm:p-8`. No shadow. A card gets a
kicker (`eyebrow`) only when it is a step or host-only. Two cards maximum visible in the open room
state before the members list.

**Steps (home).** Three columns `md:grid-cols-3 gap-8`; each `border-t border-evergreen/25 pt-5`;
number `font-display text-base font-semibold text-wax` ("01"); title `mt-2 font-display text-2xl font-semibold text-evergreen-deep`;
body `mt-2 text-base leading-7 text-muted`.

**Trust strip.** `border-y border-line py-6 grid gap-4 sm:grid-cols-3`; each item `flex gap-3 text-sm leading-6 text-ink`
with a 16px evergreen check or wax dot inline SVG.

**Badges.** `inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold leading-5`.
- Ready / set: `bg-evergreen-soft text-evergreen-deep border border-evergreen/15` (label "Ready", "Passphrase set", "Saved").
- Waiting: `bg-transparent text-muted border border-field-line/70` ("Setting up").
- Host / sealed: `bg-brass-soft text-warning-ink border border-brass/25` ("Host only", "Sealed").
- "You" / "Host" beside a name: plain small caps text (`text-xs font-semibold uppercase tracking-[0.1em] text-brass` for Host, `text-evergreen` for You), not pills. Fewer pills, clearer rows.

**Alerts (Notice).** Replace the four-border box with `rounded-r border-l-2 px-4 py-3 text-sm leading-6`:
- error: `border-danger bg-wax-soft text-danger`, `role="alert"`.
- success: `border-evergreen bg-evergreen-soft text-evergreen-deep`, `role="status"`.
- warning: `border-brass bg-brass-soft text-warning-ink`, `role="status"`.
- info: `border-field-line bg-paper text-ink`, `role="status"`.
Place field errors next to the field; reserve the top-of-form alert for server errors.

**Auth card.** `rounded border border-line bg-card p-6 sm:p-8 shadow-none`, max-w-md. Tabs:
underline tabs (`border-b border-line`, active `border-b-2 border-wax text-ink font-semibold`,
inactive `text-muted`), not a filled pill toggle. Heading `font-display text-2xl sm:text-3xl`.
Submit full primary. Confirm mode: hide tabs, put "Use a different email" as a text button.

**Invite slip.** Host only, under the room header: `rounded-sm border border-dashed border-brass/55 bg-card p-4 sm:p-5`.
Label `eyebrow text-brass` "Invite link"; hint below the row. Row `flex flex-col gap-2 sm:flex-row`:
read-only input (`font-mono text-sm bg-paper`) plus primary "Copy invite link". This is the only
dashed element on the page, so it reads as a tear-off slip.

**Members list.** No card per row. Heading row with count; `<ul className="mt-4 divide-y divide-line border-y border-line">`;
each row `flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 min-h-14`.
Name `text-base font-medium text-ink break-words`; labels after name; one status chip on the
right. Drawn state: no chips.

**Host controls.** One card, kicker `eyebrow text-brass` "Host only", title in `font-display text-2xl`,
body `text-sm sm:text-base leading-7 text-muted`, primary button "Run the draw". Confirm panel:
`mt-4 rounded border border-brass/50 bg-brass-soft p-4` with title in ink, body `text-sm leading-6 text-warning-ink`,
buttons below. The disabled state is never the only explanation: always show the helper line that
says who or what is missing. Drawn host controls are a hairline-top `<details>` with summary
"Someone dropped out? Remove a member" in `font-display text-xl`.

**Result card.** The page's one hero card: `rounded-sm border border-brass/60 bg-card p-6 sm:p-10` with
a 6px inset rule (`outline outline-1 outline-offset-[-6px] outline-brass/25`) and `shadow-letter`.
Top row: kicker (`The draw is done` / `Your match is sealed`) and a wax seal mark at 44px on the
right; when revealed, the seal is split/dimmed (reduced opacity; no gore, no broken graphics).
Sealed: title "Your match" `font-display text-3xl`, one body line, passphrase field, primary
button. Revealed: `eyebrow text-brass` "You're buying for"; name `font-display text-4xl sm:text-5xl font-semibold text-evergreen break-words`;
hairline; "Their wishlist" label; wishlist in a `bg-paper rounded p-4 whitespace-pre-wrap break-words text-ink leading-7`
block (or the empty line); budget as a `flex gap-2 text-sm` definition row without the
"Envelope version" row; footer hint plus secondary "Lock and hide". Full-width on mobile.

**Privacy disclosure.** Not a card. `border-t border-line` section with `<details>`; `<summary>`
is a 56px row: `font-display text-xl sm:text-2xl text-evergreen-deep` plus a chevron that rotates
on `[open]`. Content `pt-2 pb-8`, lead in `text-lg leading-8 text-ink max-w-[60ch]`, two columns at `md`,
list items `text-sm sm:text-base leading-7 text-ink` with brass dots. Nested fine print:
`<details className="mt-6 text-sm text-muted">` summary "The technical details" and bullets in
`leading-6 max-w-[65ch]`.

**Header account + footer.** Footer `bg-evergreen-deep text-paper`; inner `max-w-6xl px-5 sm:px-8 py-10`
with wordmark, one-line credit in `text-sm text-paper/80`, and the privacy anchor link in
`text-paper underline decoration-paper/40 underline-offset-4 focus-visible:outline-brass-bright`.

**Motion.** Transitions 150-200ms ease-out on color/border/shadow only. Unseal reveal when a
match opens: seal `scale(0.94) -> 1` and opacity, content `translateY(8px) -> 0`, 320ms ease-out,
triggered once after unlock, never on page load. Wrap every animation in
`motion-safe:` or a `prefers-reduced-motion: no-preference` query; nothing loops, autoplays,
parallaxes, or simulates snowfall. `<details>` uses native open/close.

### 4.6 References and what to borrow

| Reference | Link | Borrow this, not that |
| --- | --- | --- |
| Fraunces specimen | https://fonts.google.com/specimen/Fraunces | Old-style warmth and optical sizing; italic for one phrase per hero. |
| Instrument Sans specimen | https://fonts.google.com/specimen/Instrument+Sans | Quiet, slightly narrow UI sans that lets the display face lead. |
| PageProofer: warm editorial teardown | https://pageproofer.com/inspiration/warm-editorial | Warm paper canvas, one italicized emotional word in the headline, restrained accent use. |
| PageProofer: old-school vintage | https://pageproofer.com/inspiration/old-school-vintage | Two typographic voices (expressive serif plus tiny tracked caps), hairline rules, one accent, square corners. |
| Stripe Press | https://press.stripe.com | Editorial confidence, artifact-as-hero, generous margins; not its actual book covers. |
| Ffern | https://ffern.co | Seasonal mood through material and pacing rather than holiday symbols. |
| Papier | https://www.papier.com | Letterpress stationery and wax-seal world; the tactile gifting tone. |
| Partiful | https://partiful.com | Invite and share-link flow clarity and friendly microcopy. |
| Luma | https://lu.ma | Calm event/invite layout and single clear next action on invitee landing pages. |
| Basecamp | https://www.basecamp.com | Plain, opinionated, short copy that explains without jargon. |
| DrawNames | https://drawnames.com/ | Three-step "how it works" and "who shouldn't draw whom" vocabulary. |
| Elfster how it works | https://www.elfster.com/how-elfster-works | Participant-facing flow wording for setup, invite, wishlist, draw. |
| Giftster | https://giftster.com/ | "Not even the organizer" framing as a headline promise. |
| The Gentlewoman / Kinfolk / Monocle / Cereal | https://thegentlewoman.co.uk/ , https://kinfolk.com/ , https://monocle.com/ , https://readcereal.com/ | Masthead rhythm, folio/kicker discipline, column grids. Do not copy layouts or photography. |
| WCAG 2.2 contrast minimum | https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html | Verification basis for the token contrast pairs. |

No external images, icon packs, or third-party scripts. Every visual in this brief is CSS or
inline SVG.

---

## 5. Accessibility, responsive and keyboard checklist

**Semantics and structure**
- [ ] One `<h1>` per page and state (room title while open; "Your match" is an `<h2>` under it).
  Heading levels never skip. Sections use `aria-labelledby` pointing at their heading.
- [ ] Header is a `<header>`, main content `<main id="main-content">`, footer `<footer>`. Keep the skip link.
- [ ] Buttons are `<button type="button">` or `type="submit"`; navigation is `<a>`/`Link`. Tabs
  remain buttons with `aria-pressed` in a labelled group.
- [ ] Decorative SVGs (seal, envelope, icons) are `aria-hidden="true"` and `focusable="false"`.

**Forms**
- [ ] Every input has a persistent visible `<label>`; placeholders are examples only.
- [ ] Hints and errors are linked with `aria-describedby`; invalid fields set `aria-invalid="true"`.
- [ ] Server/form errors render in `role="alert"`; move focus to the alert or the first invalid
  field after submit. Field-level errors sit next to their field.
- [ ] Correct `autoComplete` (`email`, `current-password`, `new-password`, `nickname`,
  `one-time-code`), `inputMode`, and `spellCheck={false}` on the invite-link field.
- [ ] When an action is disabled, a visible helper explains why and how to unblock it.
- [ ] Exclusion checkboxes: `<fieldset>` + `<legend>`, each row a 44px-tall clickable label, limit
  explained in text.
- [ ] Password fields get a show/hide toggle button (label changes between "Show passphrase" and
  "Hide passphrase"); passphrase field uses `autoComplete="new-password"`, result field
  `autoComplete="off"`.

**Focus and keyboard**
- [ ] Visible focus everywhere: 2px outline, 2px offset. On light surfaces `wax` or `evergreen`;
  on evergreen bands `brass-bright`. Never remove outlines.
- [ ] Hero CTA "Start a gift exchange" sets the auth panel to Create account, scrolls to it, and
  moves focus to Email. Secondary CTA moves focus to the panel heading or Email on the sign-in tab.
- [ ] After sign-in/sign-up/confirm, focus lands on the first heading or field of the new state.
- [ ] After opening a match, focus (or a live region) announces "Match opened. You're buying for
  {name}." Move focus to the receiver name heading with `tabIndex={-1}`. "Lock and hide" moves
  focus to the card heading or passphrase field.
- [ ] Inline confirmations (draw, remove) move focus to the confirmation title/button; "Not yet",
  "Cancel", "Keep {name}" and Escape close them and return focus to the trigger.
- [ ] On room state changes (needs join, removed, drawn, updated result), move focus to the new
  state's `<h1>` and announce it via a polite live region.
- [ ] Details/summary are native; no interactive elements inside `<summary>`.
- [ ] Copy button announces success or failure in a polite live region; failure selects the field.
- [ ] Tab order follows visual order. No keyboard traps. Enter submits the focused form.

**Contrast, color, text**
- [ ] Text only in tokens from 4.2 (all tested pairs pass AA); field borders are `field-line`
  (3.3:1 or better); status never communicates by color alone (chip text is the signal).
- [ ] Body text 16px minimum, hints 14px minimum; no text over the paper texture at reduced
  contrast; placeholder is never the label.
- [ ] `::selection` uses wax on paper; `color-scheme: light`.
- [ ] Long content: room name 60 chars, display names 40 chars, wishlist 500 chars with newlines,
  emails up to about 60 chars. All headings/names use `break-words`; test with a 40-character
  unbroken name and a 500-character wishlist.

**Motion and feedback**
- [ ] `prefers-reduced-motion: reduce` disables the unseal animation and all transforms; only
  color transitions remain optional.
- [ ] Loading states have visible text ("Opening your exchange...") in `role="status"`, not just
  pulsing skeletons; skeletons are `aria-hidden` and `motion-reduce:animate-none`.
- [ ] No time-limited UI, no auto-dismissing notices, no `window.confirm`.

**Responsive targets**
- [ ] 320px: no horizontal scroll; buttons/inputs 44px tall; hero CTAs full width; meta line wraps.
- [ ] 390px (typical phone): hero artifact compact; auth card edge padding 20px; room page single
  column with 20px gutters; invite slip stacks input above button.
- [ ] 768px: steps 3-up; privacy two columns; room still single column at 42rem.
- [ ] 1280px+: home content bounded at 72rem; line lengths within limits; no stretched cards.
- [ ] 200% browser zoom on 1280px: everything remains operable and readable.
- [ ] Inputs use 16px text so iOS does not zoom on focus. Touch targets at least 44x44px,
  including the copy button, checkbox rows, disclosure summaries and inline confirm buttons.

---

## 6. Must change now (prioritized for the implementation agent)

**P0: do these first**

1. **Type and tokens.** Load Fraunces + Instrument Sans via `next/font/google`; replace
   `web/app/globals.css` tokens with 4.2; add the paper background; map headings to `font-display`
   and all UI to `font-sans`. Delete retired tokens.
2. **Home rebuild.** Signed out: hero (new H1, sub, CTAs, micro line, envelope artifact), trust
   strip, 3 steps, invite band, `#start` auth section, collapsed privacy disclosure. Signed in:
   "New exchange" card plus collapsed join disclosure. Remove the 5-step crypto "How it works",
   `ServerVisibilityPanel`, and the duplicate "Signed in as" banner.
3. **AuthPanel.** Add a controlled/default mode prop so the hero CTA opens Create account and the
   invite CTA keeps Sign in. Replace all copy per 2.4. Remove Cognito and env-var strings from
   user-facing text. Keep email across tab switches.
4. **Room page reorder.** Open: header, host-only invite slip, optional ready callout, passphrase
   card, wishlist card, members, host controls, privacy disclosure. Drawn: header, result card,
   collapsed host "Someone dropped out?" disclosure, members, one locked-summary line, privacy
   disclosure. Remove the drawn passphrase/wishlist cards and the old server visibility card.
5. **Terminology and version sweep.** Apply 2.2 across every component and error mapper: host,
   exchange, passphrase, wishlist, match, invite link. Remove "Version" badge/meta, "Envelope
   version", the version notice, "keys", "envelope", "preferences", "ciphertext", "UTF-8 bytes",
   "API" and "Cognito" from consumer UI. Keep the version logic for staleness and use the two
   humanized notices in 2.6.
6. **Copy rewrite in components.** KeySetup, PreferencesForm, ResultPanel, OrganizerPanel,
   MemberList, RoomJoinPanel, RoomHeader, CreateRoomForm, JoinRoomForm, RoomClient states and
   Notice tones per section 2. Also update the consumer-hostile strings in `web/lib/api.ts` and
   `web/lib/auth.ts` per 2.8.
7. **Privacy disclosure.** One shared component (client or server, native `<details>`) used on
   home and room, replacing `ServerVisibilityPanel`: summary, lead, two short lists, nested "The
   technical details". Update `layout.tsx` metadata (2.3) and the footer.
8. **Passphrase warning and result card.** Rewrite the warning to the non-scary two-sentence form;
   rebuild the result card as the hero card in 4.5; add live-region/focus behavior on unlock and
   lock.
9. **Preview state.** Friendly "This is a preview copy" message on home and room with setup
   details inside a collapsed disclosure (uses `SEALED_SANTA_API_URL`, not only the old public
   variables).
10. **Accessibility floor.** Labels/hints/errors wired with `aria-describedby`/`aria-invalid`;
    focus management on state changes and inline confirmations; 44px targets; reduced-motion
    guards; no heading level skips.

**P1: finish the feel**

11. Host-only invite slip component (dashed ticket, copy state, live region, hidden for members
    and when drawn).
12. Members list: single "Ready"/"Setting up" chip while open, no chips when drawn, no wishlist
    badge; "You"/"Host" labels as small caps; one-member empty state.
13. Hero envelope artifact and wax seal mark as reusable inline SVG/CSS; update `app/icon.svg`
    to the new seal if touched.
14. Restyle Notice as left-rule alerts; underline tabs in AuthPanel; buttons, fields, badges,
    cards per 4.5.
15. Responsive pass at 320, 390, 768, 1280 and 200% zoom; long-content tests.

**P2: polish if time allows**

16. Unseal motion on reveal (`motion-safe` only) and focus handoff.
17. Branded not-found/404 content matching the home layout.
18. Show/hide passphrase toggles on passphrase fields.

**Verify after implementing:** `cd web && npm run typecheck && npm run lint && npm run build`, then a
keyboard-only run of home -> create account -> create exchange -> passphrase -> wishlist -> second
member joins -> draw -> unlock result -> remove member -> re-open result. Do not run git commit or
push.

---

## 7. Demo and judge-pitch notes

**The 2-minute run (two browser windows, host and a participant, different accounts).** Pre-create
the exchange and have a third member joined so the host can remove someone if time allows.

| Time | Show | Say |
| --- | --- | --- |
| 0:00-0:15 | Home page | "Every Secret Santa app asks you to trust the host, and some let the host unhide the draw. In Sealed Santa, the host plays too and can't peek. Here's what that looks like." |
| 0:15-0:40 | Host room open: invite slip, passphrase set, wishlist; participant joins via link, sets passphrase and wishlist | "The host shares one link. Everyone sets a passphrase that never leaves their browser, and a wishlist only their Santa will see. The host sees who's ready, never what they wrote." |
| 0:40-1:05 | Host clicks "Run the draw" -> confirm -> result card appears sealed -> host opens own match | "The draw runs on AWS for a few seconds. Everyone gets one name: no self-gifts, skipped pairs respected. I'm the host and this is the only result I can open." |
| 1:05-1:30 | Participant opens their match; two names on screen, different | "Same code, two accounts, different names. Results are sealed to each person's key and opened in the browser." |
| 1:30-1:50 | Scroll to "How your privacy works", open the disclosure | "Wishlists and the draw are encrypted in the database, and the host's account has no decrypt permission. There are honest limits here too: the draw service sees plaintext in memory for a few seconds, and admin access to AWS is trusted." |
| 1:50-2:00 | Optional: host removes the third member, participant re-opens and sees the update | "If someone drops out, the host removes them and a few people are re-matched at random. No one is simply handed the dropout's name by default." |

**What the UI must make obvious without explaining**

- The viewer always knows their role: "Host only" on host controls, "You're the host" on create.
- Every locked state shows exactly one primary action: Copy invite link, Save passphrase, Save
  wishlist, Run the draw, Open my match, Join exchange.
- The privacy promise appears in exactly three places and nowhere else: the hero trust strip, the
  result card hint, and the collapsed "How your privacy works" disclosure. Nothing else on the
  page talks about encryption.
- One visual moment judges remember: the wax seal settling when a match opens.
- If a judge asks "can't you just read the server?" open the nested fine print: draw and re-match
  Lambdas see plaintext in memory, never persist or log it; AWS admins are trusted; no passphrase
  recovery.

**Do not show in the demo:** version numbers, env setup, the old crypto essay, probability math on
the main screen, or a "share my result" button.

---

## 8. Assumptions and open items

- Passphrase field labels assume a show/hide toggle is small enough to add (P2); copy works either way.
- Auth assumes Cognito email confirmation codes; if auto-confirm is enabled in a deployed pool, the
  confirm state simply never appears. Sign-up password helper matches the current policy (minimum 8,
  upper, lower, number).
- "Free to use" was dropped from the final hero micro line to avoid a pricing claim the project may
  change; re-add only if the team wants that promise.
- The "ready callout" for the host when everyone is ready (3.3 item 2) is a small, optional
  enhancement; the host controls card already carries the readiness message if time is short.
- Removing the invite slip for non-host members changes visible behavior; the invite URL is still
  in the address bar and any member can forward it, so this is clutter reduction, not a security
  control.
- Product names and details of competitors in 1.5 are from December 2026 third-party comparisons
  and their public pages; re-verify before putting any competitor claim in a pitch slide.
