# Phone frontend

[Issue #123](https://github.com/phanmi/tyler_agent/issues/123) | [Roadmap](../ROADMAP.md) | [Frontend standards](../standards/FRONTEND_STANDARDS.md) | [Backend standards](../standards/BACKEND_STANDARDS.md) | [Cloud deployment](../deployment/CLOUD_DEPLOYMENT.md)

This tracker covers issue #123: running the frontend on iPhone and Android as a web app added to the home screen. The requirements and acceptance criteria are in #123. This document records the plan, the designs, the decisions and the progress, so the work can resume one step at a time.

**Direction:** our own server serves the existing React screens on the same origin as `/api`, and a phone signs in once with the server's access token. Decided by the maintainer on 2026-11-10 and 2026-11-25.

## Decisions

#123 has the full wording of each. A later decision is added here with the next number.

| | Date | Decision |
|---|---|---|
| D1 | 2026-11-10 | Tyler on a phone is a web app added to the home screen, on iPhone and Android. There is no native wrapper and no app store. |
| D2 | 2026-11-10 | Our own server serves it, on the same origin as `/api`. |
| D3 | 2026-11-10 | The existing React screens are reused. The desktop app stays, with its local backend. |
| D4 | 2026-11-25 | The user pastes the access token once into a field. The backend checks it and sets an `HttpOnly`, `Secure` cookie that holds the token itself. Nothing is kept in the browser's storage, so FE-14 holds as written. |
| D5 | 2026-11-25 | The cookie lasts 90 days and is renewed on every use. |
| D6 | 2026-11-25 | Supported phones are the Samsung Galaxy S25 Ultra, in Chrome and in Samsung Internet, and in Safari any iPhone that came out in the last five years. |
| D7 | 2026-11-25 | Portrait only. |
| D8 | 2026-11-25 | When a chat is cut off, the app loads the chat history and the day's records from the server again when the user comes back. It does not ask the user to send the message again. |
| D9 | 2026-11-25 | The check on real phones is made against the development machine, over HTTPS, before the server is switched on. The cookie is `Secure` there too. |
| D10 | 2026-11-25 | Caddy serves HTTPS in both places. On the development machine it uses its own local certificate authority, and that authority's root certificate is installed once on each phone. |
| D11 | 2026-11-26 | Every PR of this work has a mandatory check that Tyler still runs on a PC. [The PC check](#the-pc-check) says what it is. |
| D12 | 2026-11-26 | The design for PR A is approved, in the words "approve the design, start step 3". The [execution record](#2026-11-26-step-2-the-design-for-pr-a) says what the design held when that was said. |
| D13 | 2026-11-27 | Behind Caddy, the backend takes the page's scheme, host and port from the forwarded headers that Caddy sends. That is option A of [Q1](#q1-decided-as-d13). |
| D14 | 2026-11-29 | The check of step 9 is made on the Galaxy alone. No iPhone is at hand, and the Galaxy is enough for now. The [execution record](#2026-11-29-step-9-the-check-on-the-galaxy) says what that leaves unchecked. |
| D15 | 2026-11-29 | Signing out while another tab has a request under way is fixed on the server, in [#130](https://github.com/phanmi/tyler_agent/issues/130), and not in PR A. #130 is done before the server is switched on. The [execution record](#2026-11-29-pr-a-the-other-tab-goes-to-130) says how this was decided. |
| D16 | 2026-12-02 | Two cases of a chat go to [#132](https://github.com/phanmi/tyler_agent/issues/132), with a design first, and not into PR B: a chat request that the browser sends a second time by itself, and a chat request that never ends. The [execution record](#2026-12-02-pr-b-the-nine-findings-are-decided) says how this was decided. |
| D17 | 2026-12-02 | [#132](https://github.com/phanmi/tyler_agent/issues/132), [#133](https://github.com/phanmi/tyler_agent/issues/133) and [#134](https://github.com/phanmi/tyler_agent/issues/134) are addressed in a fourth PR of this work, PR D. PR B stays as it is. The [execution record](#2026-12-02-pr-b-the-second-review-and-pr-d) says how this was decided, and what in it is the agent's reading. |
| D18 | 2026-12-05 | The design for PR C is approved, in the words "approve the design, all as proposed". The [execution record](#2026-12-05-steps-17-and-18-the-server-serves-the-page) says where the code differs from it. |
| D19 | 2026-12-05 | The built frontend and Caddy's configuration reach the host in the backend's image. That is option A of [Q2](#q2-to-q4-decided-as-d19-to-d21). |
| D20 | 2026-12-05 | The host's first boot starts Caddy, as before. A host that exists is created again once for PR C. That is option A of [Q3](#q2-to-q4-decided-as-d19-to-d21). |
| D21 | 2026-12-05 | A phone opens the one name that the host has: `api.` followed by the domain. That is option A of [Q4](#q2-to-q4-decided-as-d19-to-d21). |
| D22 | 2026-12-06 | A deployment has Caddy load the new configuration before it stops the old backend, and not after. A configuration that does not load then leaves the backend alone. This changes the order in answer 2 of the [design for PR C](#pr-c). It is option C of finding 4 of the review of PR C, decided with the other findings in the words "fix the comment as all as proposed". |
| D23 | 2026-12-06 | A web folder on the host holds the name of the image it came out of. A previous web folder that is still there when a deployment starts means that the last deployment was cut off. The script then puts that folder back, and its rollback goes to the image the folder names, not to the container on the host. This adds to answer 2 of the [design for PR C](#pr-c). It is option A of the [finding on the fixed PR C](#2026-12-06-pr-c-the-review-of-the-fixed-head), decided in the words "A, fix it, commit and push, reply to the comments". |
| D24 | 2026-12-06 | A deployment that follows one that was cut off first rolls that one back completely, before it pulls anything: the page, a Caddy that is not up, and the backend, which goes back to the image that the previous web folder names. What does not come back is printed, and the deployment goes on. This extends D23. It is option A of the [two findings on D23's fix](#2026-12-06-pr-c-a-cut-off-deployment-is-rolled-back-completely), decided in the same words, "A, fix it, commit and push, reply to the comments". |
| D25 | 2026-12-06 | The rollback of D24 brings the backend back first and the page last. The previous web folder is the only sign that a deployment was cut off, so it stays where it is until the backend step has ended, and a rollback that is cut off too is done again by the next deployment. This changes the order of D24. It is option A of the [finding on D24's fix](#2026-12-06-pr-c-the-sign-of-a-cut-off-deployment-stays-until-the-backend-is-back), decided in the same words once more. |
| D26 | 2026-12-06 | The rollback of D24 waits for a backend of the image from before that already runs, as it waits for one that it started. It starts the image again when that backend does not answer. It is option A of the [finding on D25's fix](#2026-12-06-pr-c-the-recovery-waits-for-a-backend-that-already-runs), decided in the same words again. |
| D27 | 2026-12-06 | A deployment that was cut off is finished by running the deployment again. Until then the host stays as it was left, and nothing on the host mends it by itself. The workflow that failed is the sign, and the next deployment first rolls back the one that was cut off (D23 to D26). This is the designed behaviour, and no follow-up issue comes out of PR C. It is option B of [the question of the follow-up issue](#2026-12-06-pr-c-a-deployment-that-was-cut-off-is-finished-by-the-next-one), decided in the word "B". |
| D28 | 2026-12-07 | The [design for PR D](#pr-d) stands as it was proposed. The maintainer decided its four questions as A (D29 to D32) and had the design committed, in the words "A for all four, commit and push the design". The agent takes these words for the design's approval, and not for the start of step 20. The [execution record](#2026-12-07-pr-d-the-four-questions-are-decided) says why. |
| D29 | 2026-12-07 | The backend keeps what it knows about a chat message in memory, for the newest 100 messages, and not over a restart. The number is the agent's, and the maintainer did not change it. That is option A of [Q5](#q5-to-q8-decided-as-d29-to-d32). |
| D30 | 2026-12-07 | Whether a failed run may have saved something is taken from the session's ledger, for every way a run can end. That is option A of [Q6](#q5-to-q8-decided-as-d29-to-d32). |
| D31 | 2026-12-07 | `App` forgets a given-back message once the message field has it. A draft is lost when the user leaves Chat, as before. That is option A of [Q7](#q5-to-q8-decided-as-d29-to-d32). |
| D32 | 2026-12-07 | A chat request that arrives after the backend said that it does not know the message stays possible, and runs. That is option A of [Q8](#q5-to-q8-decided-as-d29-to-d32). |
| D33 | 2026-12-07 | A write that Java refused keeps counting as one that may be saved. `saved` stays what the session's ledger holds (D30), and the ledger marks every write operation that failed as one whose end is not known. So the page warns about the Calendar for a message whose write a validator refused, where nothing was saved. It is option A of [the finding of step 20](#2026-12-07-pr-d-a-refused-write-still-counts-as-maybe-saved), decided in the words "A, commit and push step 20, then start step 21". |
| D34 | 2026-12-07 | PR D resolves every open issue numbered 130 to 137: [#130](https://github.com/phanmi/tyler_agent/issues/130), [#132](https://github.com/phanmi/tyler_agent/issues/132), [#133](https://github.com/phanmi/tyler_agent/issues/133), [#134](https://github.com/phanmi/tyler_agent/issues/134), [#136](https://github.com/phanmi/tyler_agent/issues/136) and [#137](https://github.com/phanmi/tyler_agent/issues/137). The numbers 131 and 135 are merged PRs of this work. This widens D17 by #130, #136 and #137, and it takes the place of the small PR of its own that #136 was to get. The maintainer set it in the words "I want to make a requirement where all issues from 130 to 137 needs to be resolved by this pr". The [execution record](#2026-12-07-pr-d-it-resolves-every-open-issue-from-130-to-137) says what follows, and what in it is the agent's reading. |
| D35 | 2026-12-07 | A question about a message that still waits when the page is shown again is cancelled and asked anew. So `useCutOffRecovery` does not stay as it is, which changes answer 7 of the [design for PR D](#pr-d). It is option A of [Q9](#q9-decided-as-d35), decided in the words "A, commit and push step 22, then start step 23". |
| D36 | 2026-12-08 | The [design for signing out on the server](#pr-d-signing-out-on-the-server) is approved as it was proposed, in the words "all as proposed". The same words decided its three questions as A (D37 to D39). The agent takes them for the start of step 26 too, and not for a commit. The [execution record](#2026-12-08-pr-d-the-design-for-signing-out-is-approved) says why. |
| D37 | 2026-12-08 | The cookie holds the token and the ID of its sign-in. This changes D4 in that one point: the token is still in the cookie, and it is still the proof. That is option A of [Q10](#q10-to-q12-decided-as-d37-to-d39). |
| D38 | 2026-12-08 | The page keeps cancelling its own requests when it signs out. The server is what keeps a signed-out browser out. The cancelling keeps a late answer to the page's own requests from putting the old cookie in the place of a new sign-in's. That is option A of [Q11](#q10-to-q12-decided-as-d37-to-d39). |
| D39 | 2026-12-08 | A late answer after the next sign-in stays possible. When the user signs out and signs in again, and only then an answer arrives to a request that another tab had under way from before the sign-out, the browser holds the old cookie, the server refuses it, and the user signs in once more. That is option A of [Q12](#q10-to-q12-decided-as-d37-to-d39). |
| D40 | 2026-12-08 | In the food calendar, a delete that is confirmed while the day is being read again deletes what the confirmation names: the one record, or the records of the day. This decides the first acceptance criterion of [#136](https://github.com/phanmi/tyler_agent/issues/136), which left open whether such a confirm deletes or says that it did not. It is option A of [Q13](#q13-decided-as-d40). |
| D41 | 2026-12-08 | The seven findings of the two reviews of PR D are decided as the agent proposed, in the words "all as proposed, post them and apply the fixes". Two of them leave what happens as it is: a question about a message keeps its request thread until the message's run has ended, and after a cancelled chat the reason for a failed run is not shown, which also reaches the desktop app. One changes a sentence of the [design for signing out](#pr-d-signing-out-on-the-server): after a sign-out that no answer confirmed, the page no longer says that the browser is still signed in. The [execution record](#2026-12-08-pr-d-the-pr-is-opened-and-the-two-reviews-are-decided) has each finding. |
| D42 | 2026-12-08 | #123 is open again. The merge of PR D closed it, through a sentence in the PR's description, and the maintainer had it reopened in the words "reopen #123 and raise the docs pr for the record". The [execution record](#2026-12-08-pr-d-the-merge-and-123-is-opened-again) says how it was closed, and D43 says what ends #123. |
| D43 | 2026-12-08 | #123 stays open until its iPhone criteria are checked. That is answer A1 of [Q14](#q14-decided-as-d43), which the maintainer chose in the words "A1 for finding 5". |
| D44 | 2026-12-08 | The iPhone criteria of D43 count as checked when the check of steps 9 and 15, as it was made on the Galaxy, is made on one real iPhone of the supported range in Safari, and the size of the smallest supported iPhone is checked. The maintainer chose the check over a list of criteria, as option A of a review finding on [Q14](#q14-decided-as-d43). The [execution record](#2026-12-08-the-entry-on-the-merge-its-pr-and-the-reviews) has the finding. |

### Points in #123 the maintainer has not confirmed

#123 states these. They came from how the decisions were read, not from the maintainer's own words.

- The five years of D6 are counted from the day of the check.
- The smallest supported iPhone is the iPhone SE of 2022.
- The real-phone check needs one real iPhone of the supported range. The smallest size may be checked in a desktop browser set to that size.
- Tablets are not supported.
- On the server, Caddy keeps the public certificate it gets today.
- The docs say how to install the root certificate on a phone and how to remove it.

### Waiting for a decision

Nothing is waiting.

### Q14, decided as D43

**Q14. What ends #123.** The merge of PR D closed #123, and the maintainer had it reopened without saying what ends it (D42). A review of the record's [entry on the merge](#2026-12-08-pr-d-the-merge-and-123-is-opened-again) found that the plan named no condition and gave the agent's reading in its place. The agent asked on the PR of that entry, and the maintainer chose A1 on 2026-12-08, in the words "all as proposed, A1 for finding 5".

- **Why it was asked:** #123 has criteria that name an iPhone, and no iPhone is at hand. D14 left the iPhone out of step 9, and step 15 still asks for one. So #123 can stay open for a time that nobody has set.
- **A1. #123 stays open until its iPhone criteria are checked (chosen).**
  - **What counts as checked (D44):** the check of [step 9](#2026-11-29-step-9-the-check-on-the-galaxy) and [step 15](#2026-12-03-step-15-the-check-on-the-galaxy), as it was made on the Galaxy, is made on one real iPhone of the supported range in Safari, and the size of the smallest supported iPhone is checked. For the size, #123 lets a desktop browser set to it stand in when no such phone is at hand.
  - **Why it is a check and not a list of criteria:** the question did not say which criteria the iPhone criteria are. The agent first read them as the five in #123 that name an iPhone or all three browsers. A review found that this leaves out the criterion on the on-screen keyboard, which names no phone, while [Not known yet](#not-known-yet) has Safari's keyboard as a thing for the first check on an iPhone. Signing in, signing out and a cut-off chat were left out in the same way. The maintainer then chose the check.
- **A2. #123 ends when the Galaxy works against the real server.** The iPhone criteria move to an issue of their own.
- **A3. The maintainer ends #123 by hand,** and the plan names no condition.

### Q13, decided as D40

**Q13. A delete that is confirmed while the day is being read again.** The first acceptance criterion of [#136](https://github.com/phanmi/tyler_agent/issues/136) allows two outcomes: the confirm deletes what was captured, or it tells the user that nothing was deleted. The agent asked before [step 27](#2026-12-08-pr-d-step-27-the-food-calendars-two-faults) was built, and the maintainer chose A on 2026-12-08, by picking the option "A. Delete it" of the three.

- **How it happens:** the user opens the confirmation for a record or for the day. A chat answer arrives, and the calendar reads the day again. The user confirms before that read is back.
- **A. Delete it (chosen).** The confirmation holds the record's ID, or the date. The confirm deletes that, also while the day is being read again, and the day is then read anew.
  - It is the smallest change: the confirm no longer asks whether the day is ready.
  - "Delete all for this day" then also deletes a meal that the answer's run has just recorded and that the list had not shown yet. A confirm one moment before the answer arrives does the same without this change.
- **B. Delete nothing, and say so.** The dialog closes, and the panel says that nothing was deleted because the day's records were being read again. The user looks at the new list and deletes again.
  - Nothing is deleted from a list that the page knows to be out of date.
  - It costs the user a second try, and the page a message of its own.
- **C. Mixed.** One record is deleted as in A, because its ID is exact. "Delete all for this day" deletes nothing and says so as in B, because the day may hold a record that the user has not seen.
  - It needs both paths and the tests of both.

### Q10 to Q12, decided as D37 to D39

The three questions of [the design for signing out on the server](#pr-d-signing-out-on-the-server). The maintainer chose A for each on 2026-12-08, in the words "all as proposed", and approved the design with them (D36). The agent had proposed A for each.

**Q10. What the cookie holds.** #130 asks the design to say what becomes of D4.

- **A. The token and the ID of the sign-in (chosen),** as answer 1 says. The token stays the proof, and the ID only says which sign-in a cookie belongs to. D4 changes in that one point.
- **B. The ID and a keyed hash of it, and no longer the token.** The server makes the hash with the token as its key. So it still keeps no list of the sign-ins it gave out, and a new token still signs every browser out.
  - The token is then in no browser. Someone who copies a cookie out of a phone holds that one sign-in, and signing that phone out ends the copy too. With A the copy holds the token, and only a new token ends it.
  - It costs the hash and its tests, and D4 changes more. #130 leaves replacing the token out of its scope.

**Q11. The page's own cancelling when it signs out.** #130 leaves it to the design whether it stays.

- **A. It stays (chosen),** as answer 5 says. The page's code does not change but for a comment.
- **B. It goes.** `api.ts` loses the signal that every request shares, what joins it to a request's own signal, and their tests.
  - The page gets smaller, and a sign-out that fails no longer cuts a running chat off.
  - The case of answer 6 can then happen with one tab: the user signs out while Tyler answers, signs in again before the answer arrives, and is asked for the token a second time.

**Q12. A late answer after the next sign-in,** which is answer 6.

- **A. It stays possible (chosen).** It takes a second tab with a request under way, and a sign-out and a new sign-in before that request is answered. It costs pasting the token once more.
- **B. The server decides on the renewal when the answer is ready,** and not when the request arrives. The filter then holds every answer to a cookie request back until the work is done, and leaves the cookie off when the ID signed out meanwhile.
  - It closes the case, but for the moment between that look and the answer leaving.
  - Every answer to a phone's page is then kept in memory before it is sent. That changes the way of every request, for a case that costs one more sign-in.

### Q9, decided as D35

**Q9. A question about a message that never ends.** [Step 22](#2026-12-07-pr-d-step-22-the-page-asks-what-became-of-a-cut-off-message) found it. The maintainer chose A on 2026-12-07, in the words "A, commit and push step 22, then start step 23".

- **How it happens:** the page asks what became of a message, and the question waits on the backend until the message's run has ended. The phone puts the page to sleep meanwhile, and leaves that request waiting for ever, as #132 fears for the chat request. Nothing ends it then: the screen stays at "Checking with the server what became of your message...", with a closed message field. Step 21 guards the chat request against this, and nothing guards the question.
- **What is not new:** before step 22 the read of the conversation could be left waiting in the same way. It waited on the server for 30 seconds at most, and the question can wait as long as a run takes.
- **What is not known:** whether a phone leaves a request waiting so at all ([Not known yet](#not-known-yet)).
- **A. Cancel a question that still waits when the page is shown again, and ask anew (chosen),** as the page does with the chat request. Asking twice is safe, because the question starts no run. This changes `useCutOffRecovery`, which the [design](#pr-d) leaves as it is: a question that is under way becomes due again when the page is shown again, and the hook hands out a signal that cancels the request. The agent proposed this.
- **B. Leave it.** Closing Tyler and opening it again ends it. The screen then shows the server's conversation, and nothing says what became of the message.

### Q5 to Q8, decided as D29 to D32

The four questions of [the design for PR D](#pr-d). The maintainer chose A for each on 2026-12-07, in the words "A for all four, commit and push the design". The maintainer was asked them as Q1 to Q4 of that design. The plan had a Q1 to Q4 already, so they are numbered on from there.

**Q5. Where the backend keeps what it knows about a message.**

- **A. In memory (chosen),** as answer 3 of the design says. After a restart the page is told that the backend cannot tell, and warns (the fifth row of answer 5's table).
  - A restart between a message and the page's question takes a deployment or a crash while a phone's page waits. The page then warns and does not guess.
- **B. On disk too:** a table in the SQLite database, through a new DAO. The backend then knows after a restart as well.
  - An entry that is still running when the backend starts belongs to a run that the stop ended, and counts as failed with something maybe saved. The fifth row and `remembersForMs` go.
  - It costs a DAO with its SQL and schema, their tests, and two writes for each chat.

**Q6. What `saved` is taken from.**

- **A. The session's ledger (chosen),** for every way a run can end. `PythonWorker` gets the one method of answer 7. The ledger is there, and it is exact.
- **B. Whether the run started.** Every failed run that started counts as "something may be saved", and `PythonWorker` is not touched. A run that failed at the provider before any tool ran then warns about the Calendar too, and its message is not given back.

**Q7. Who has the given-back text (#134).** The two ways are the issue's.

- **A. `App` forgets the text once the composer has it (chosen),** as answer 6 says. A draft is lost when the user leaves Chat, as today.
- **B. `App` owns the draft.** A draft then survives leaving Chat, given back or typed, which is a change that #134 does not ask for.

**Q8. A chat request that arrives after the backend said "unknown".**

- **A. It stays possible (chosen),** as answer 5 says. The page cancels its request before it asks, so the browser sends it no more. What is left is a request that was on its way already and that the question overtakes.
- **B. The backend refuses it.** It makes an entry for an ID that it was asked about and did not know, and refuses a chat request that comes with that ID later. The question then changes something on the server, so it becomes a `POST`. "Did not reach the server" then also means that the message will not run.

### Q2 to Q4, decided as D19 to D21

The three questions of [the design for PR C](#pr-c). The maintainer chose A for each on 2026-12-05, in the words "all as proposed".

**Q2. How the built frontend and Caddy's configuration reach the host.**

- **A. In the backend's image (chosen).** One image holds the backend, the page and Caddy's files. The deploy script copies the page and the files out of it on the host.
  - One thing is built, pushed and rolled back. No new AWS resource, and no new permission.
  - The image takes longer to build, and holds files that the backend never reads.
- **B. A second image, for Caddy,** built from Caddy's image with the page and the files in it.
  - Each image holds what its container uses.
  - A deploy pushes two images and replaces two containers, and Caddy is started again on every deploy. It needs a second registry in Terraform, and the permissions for it.
- **C. A packed file in S3.**
  - The image stays as it is.
  - It needs a bucket and permissions for both roles, and two things have to be kept in step and rolled back together.

**Q3. Who starts Caddy on the host.**

- **A. The bootstrap script, as today (chosen).** It knows the host's name from Terraform.
  - A host that exists is created again once for this PR. The data volume is kept.
  - A later change to how Caddy is started, such as a new version of Caddy, needs the same. That is so today.
- **B. The deploy script.** It starts Caddy when Caddy is not running as the script expects.
  - No host is created again, now or for a later change.
  - The script needs the host's name, which the workflow does not have today, and Caddy's version would be named in the script and no longer in Terraform.

**Q4. The address that a phone opens.** D2 puts the page on the API's origin, and the host has one name today: the API's, `api.` followed by the domain.

- **A. Keep that one name (chosen).** A phone opens `https://api.<domain>`. Nothing changes in Terraform.
- **B. Add a second name for the page,** such as `app.<domain>`. Caddy serves the page and `/api` under both names, so D2 holds for each. It needs one more DNS record and one more variable.
- **What a later change costs:** a sign-in and a home-screen icon belong to one address. Each phone signs in once more and adds the icon again.

### Q1, decided as D13

**How the backend learns that the page and the API are one origin when Caddy is in front.** Step 4 found this by calling the real backend the way Caddy would pass a phone's requests on. The maintainer chose A on 2026-11-27.

- **What happens:** a browser names the page's origin on every request that is not a plain read, also on the page's own requests. On the phone that is `Origin: https://<host>`. Caddy passes the request to the backend over plain HTTP, so the backend takes itself for `http://<host>`, and Spring's CORS handling takes the request for one from another origin. It allows only the desktop page, so it answers 403. Signing in is such a request, and so is every write, a chat message among them. Plain reads pass.
- **A. Forwarded headers (chosen).** The backend that runs behind Caddy is started with `server.forward-headers-strategy=native`. It then takes the scheme from the `X-Forwarded-Proto` header that Caddy sends. That is one setting in the container image and one in the development start of step 7. The desktop app does not get it. Step 4 tried it on the real backend: signing in and writing pass, and a write from another website is still refused. Tomcat believes these headers only from a private or loopback address, which is where Caddy is. Caddy then has to listen on port 443, or send the port too. Step 7 made it send the port.
- **B. A setting that names the page's origin,** added to the origins that CORS allows. No header is trusted. The address is then set in two places, Caddy and the backend.
- **C. CORS learns the rule the filter has:** an `Origin` of `https://` followed by the request's `Host` is the server's own page. There is no setting, but it replaces a part of Spring's CORS handling.
- **A was proposed** as the usual way to run Spring behind a proxy, and as the one that was tried.

## The code when the plan was set up

| Place | How it was | Steps that change it |
|---|---|---|
| `frontend/src/main.tsx` | It takes the backend address and the access token from `window.tylerBackend` when the page is loaded from a file, which is the desktop app. A page served any other way starts with neither. | 5 |
| `frontend/src/api.ts` | Every request goes through `apiFetch`, which adds the token header. `configureApiBaseUrl` accepts only `http://127.0.0.1:<port>`. | 5, 6 |
| `frontend/vite.config.ts` | In development the Vite proxy adds the token to `/api` requests, so the page never holds it. | 5 |
| `ApiAccessTokenFilter` | It reads the token from the `X-Tyler-Token` header only, and refuses every path without it. | 3, 4 |
| `CorsConfig` | It allows calls from the desktop page only. | None, because the phone page is on the API's own origin. Step 4 found that the backend does not see that behind Caddy, and D13 settles it without a change here: see [Q1](#q1-decided-as-d13). |
| `frontend/index.html` and the styles | There is a viewport tag, and no manifest or icons. The CSS has one media query, in `workout.css`. | 10, 11, 12 |
| `TitleBar` | Its window buttons do nothing in a browser. | 11 |
| `infra/aws/bootstrap.sh.tftpl` | Caddy on the host passes every request to the backend. | 17, 18 |
| `.github/workflows/deploy.yml` | A deploy builds, tests and ships the backend image only. | 18 |

Nothing else in `frontend/src` depends on Electron.

## The split

The work is the four PRs A to D, and one more that has only the documents of step 14: PR B was merged before that step was done. A, B and C come in this order. D was added on 2026-12-02 (D17) with no place in the order, and it came last.

- **A. Start in a browser and sign in.** It has the backend and frontend changes for signing in, and the Caddy setup for the development machine, so that the phones can be checked from this PR on.
- **B. Phone layout.** It has the layout, the manifest and icons, and what the app does when a chat is cut off.
- **C. Serving on the server.** Caddy on the server serves the built files beside `/api`, and a deploy ships them.
- **D. One chat message, one run.** The backend can tell one chat message from another, so a message runs once however often its request arrives, and the page can ask what became of it. It addresses #132, #133 and #134, which came out of the reviews of PR B. It also resolves #130, #136 and #137 (D34): signing out on the server, two faults of the food calendar, and a development launcher that keeps running after it is stopped.

Switching the server on is done by hand after the PRs of this work. It is not part of #123. PR D is one of the PRs it waits for: #130 is done before the server is switched on (D15), and PR D has #130 (D34).

## Designs to approve first

PRs A, C and D each need a short design that the maintainer approves before the code is written. PR D needs a second one, for signing out on the server (#130, step 25), which came into the PR with D34.

### PR A

It adds a second way to start the frontend and a second way to prove who is calling. The design answers six questions.

**1. How the sign-in request gets past `ApiAccessTokenFilter`.** It does not have to. The filter refuses every path, and it checks every path on purpose: its Javadoc says a test on the start of the address could be got around. So the filter gets no path that it lets through.

- **Signing in** is `POST /api/session`. The token screen sends the pasted token in `X-Tyler-Token`, the header the filter already checks. A wrong token gets the filter's usual 401, and the token screen shows that as a wrong token. With the right token the request reaches the controller, which only sets the cookie.
- **Signing out** is `DELETE /api/session`. It expires the cookie.
- **The cookie** is named `__Host-tyler-token` and holds the token. It is `HttpOnly` and `Secure`, with `SameSite=Strict`, `Path=/` and a `Max-Age` of 90 days. A browser accepts a `__Host-` cookie only over HTTPS and only from the host itself, so another host of the same domain cannot replace it.
- **The classes:** `ApiAccessToken` is the one reader of the configured token, so the header check and the cookie cannot disagree. `AccessTokenCookie` makes the cookie for signing in, signing out and renewing, and reads it from a request. `SameOriginCheck` holds the rule of answer 2. `SessionController` has the two endpoints. Nothing shared grows: the filter has no list of paths, and no other controller changes.

**2. How a request from another website is refused.** Another site cannot send the token header, but a browser sends a cookie on its own. Two things stop it.

- **The browser:** with `SameSite=Strict` it does not send the cookie with a request that another website started.
- **The filter:** it accepts the cookie only when the request comes from the server's own page. The browser's `Sec-Fetch-Site` header decides: anything but `same-origin` is refused. A browser too old to send that header must name the server in `Origin`, as `https://` followed by the request's own `Host`. A request with neither header passes, because it is such a browser's plain read, whose answer another website cannot see. A refused cookie request gets the same 401 as a request with no token.

A request that sends the token header is judged by the header alone, so the desktop app is unchanged, and a cookie never lets a wrong pasted token in. The filter sets the cookie again on every request that the cookie carried, which is the renewal of D5.

**3. How the page tells a phone's browser from `npm run dev`.** The token screen exists only in a built page that a web server serves. The desktop app loads its page from a file, and `npm run dev` is not a built page (`import.meta.env.DEV`), so neither can show it. A built page calls its own origin, as browser development does today, and shows the token screen when the server refuses the access token. The filter marks that 401 with the header `WWW-Authenticate: TylerToken`, because a controller answers 401 too when a model provider rejects its API key, and that must not send the user to the token screen.

**4. Where the token could leak.**

- **URLs:** no route takes the token in its path or its query. It travels in the header when signing in, and in the cookie after that.
- **The backend's log:** the filter logs the method and the path of a refused request and never a header. The controller logs that a browser signed in or out. Nothing logs a `Set-Cookie` header.
- **Caddy's log:** Caddy writes a request's headers with every error it reports, for example when the backend is down, and it would write them in an access log. It hides `Cookie` and `Set-Cookie` on its own, and not `X-Tyler-Token`. `caddy/logging.caddy` removes that header from Caddy's default log, and every Caddy configuration imports it. Neither configuration turns an access log on. Step 7 checked what Caddy writes, and step 17 checks it for the server's configuration.
- **The page:** it holds the token only in the field until the sign-in request is answered. It writes it to no storage.

**5. What address a phone uses to reach the development machine.** The address is one setting of the development Caddy configuration, the `TYLER_SITE_HOST` variable of `npm run phone`. It can be the machine's name on the home network or its IP address, and Caddy issues the local certificate for whatever is set. Step 9 records which one the phones could open.

**6. Whether the Caddy setup for development and for the server come from one source.** Yes. The folder `caddy/` holds what both must share, in two files, because Caddy takes a log setting only in its global options and the rest only in a site.

- **`site.caddy`** has the security headers, serves the built files, and passes `/api` to the backend with the forwarded port of D13.
- **`logging.caddy`** has the log filter of answer 4.
- **`Caddyfile.development`** imports both, and adds its own address and the local certificate authority.

The PR C design says how the server gets the same two files. In both places Caddy must pass the browser's `Host` header on to the backend unchanged, because the `Origin` rule of answer 2 compares against it.

### PR C

It changes what a deploy ships. The design below was written in step 16, and the maintainer approved it on 2026-12-05 (D18). Its three questions were decided as it proposed ([D19 to D21](#q2-to-q4-decided-as-d19-to-d21)). It stands here as it was approved. The [execution record](#2026-12-05-steps-17-and-18-the-server-serves-the-page) says where the code differs from it. D22 changed the order of a deployment afterwards: steps 2 and 3 of answer 2 change places, and a failed step 3 no longer starts the previous image, because the backend was not stopped. D23 to D26 added what a deployment does after one that was cut off, and D27 that nothing else mends it.

**How it is today.** The host runs two containers on one Docker network.

- **Caddy** is started once, by the bootstrap script on the host's first boot. That script also writes Caddy's configuration: every request for the host's name goes to the backend.
- **The backend** is started by a deploy. The workflow builds one image, tests it, pushes it, and runs `deploy/deploy-on-host.sh` on the host. That script stops the old container, starts the new image, and starts the previous image again when the new one does not answer.
- **Terraform ignores a change to the bootstrap script on a host that exists** (`ignore_changes` in `infra/aws/host.tf`). So what the bootstrap script sets up reaches a host only when the host is created.

**1. Where the built frontend is kept, and how Caddy gets it.**

- **It travels in the backend's image.** The `Dockerfile` gets a stage that builds the frontend, with the Node version that CI uses. The image gets one more folder, `/app/web`:
  - `/app/web/frontend` has the built files.
  - `/app/web/caddy` has the repository's `caddy/` folder: the two shared files, and a new `Caddyfile.server`.
- **The backend does not serve this folder.** Its filter refuses every path without the token, on purpose, and the page files need no token. So Caddy serves them, as on the development machine.
- **On the host, the deploy script copies `/app/web` out of the image** that it has pulled, to `/opt/tyler/web` on the root disk. No container is run for that. The folder is not on the data volume: it can be made again from the image, and the data volume's snapshots are for data.
- **Caddy reads the folder.** Its container has `/opt/tyler` mounted, read-only, and runs with `/opt/tyler/web/caddy/Caddyfile.server` as its configuration.
- **`Caddyfile.server` is the development Caddyfile without the local certificate authority.** It imports `logging.caddy` and `site.caddy`, as answer 6 of PR A's design asks. Its three values come from the container's environment: the host's name, the folder of the built files, and the backend's address. The bootstrap script sets them from Terraform's values. So the image holds nothing that belongs to one host.
- **Caddy keeps the public certificate it gets today.** Its data stays on the data volume.

**2. How one deploy ships both as one version, and how a rollback restores both.**

- **One image is one version.** The page, Caddy's configuration and the backend in it are built from one commit. The workflow builds, tests, pushes and deploys one image, as today.
- **A deploy on the host, in order:**
  1. Pull the image, and copy its web folder to the host, beside the one in use.
  2. Stop the old backend, as today.
  3. Put the new web folder in place, and have Caddy load its configuration again.
  4. Start the new backend and wait until it answers, as today.
  5. Remove the previous web folder, and the images that are no longer used.
- **A rollback:** when step 3 or step 4 fails, the script puts the previous web folder back, has Caddy load it again, and starts the previous image.
- **The previous web folder stays on the host until the new deploy has succeeded.** So a rollback does not depend on what the previous image holds. That matters for the first deploy after this PR, whose previous image has no web folder.
- **Caddy is not started again by a deploy.** It loads the new configuration while it runs. [Caddy's documentation](https://caddyserver.com/docs/api#post-load) says that when a new configuration fails, "the old config is rolled back into place without downtime". The script takes a failed load for a failed deploy. The documentation does not say what the `caddy reload` command reports when the load fails, so step 17 tries it.
- **What a phone sees during a deploy** is what it sees today: `/api` does not answer while the backend starts, and a chat in progress is lost. A page that was open before keeps its old scripts until it is opened again. The page file is served with `no-cache`, so the next open gets the new build.

**3. What changes in the Terraform and bootstrap files, and whether the host has to be created again.**

- **The bootstrap script** no longer holds Caddy's real configuration. It still starts Caddy, now with the mount and the three values of answer 1.
  - Until the first deploy there is no web folder. So the script writes a placeholder `Caddyfile.server` that answers every request with 503 and "Tyler is not deployed yet". Caddy gets its certificate with it, as it does today before the first deploy.
- **`host.tf`** passes the same values to the bootstrap script as today. There is no new AWS resource and no new permission: the host's role can pull the image already, and the deploy role can push it.
- **The host is created again once, if one exists.** The Caddy container of an existing host has the old mount, and the bootstrap script runs only on a first boot. `terraform apply -replace=aws_instance.host` does it. The data volume is kept, and Caddy's certificate with it. The backend runs on the new host after the next deploy.
- **The `Dockerfile`** sets `SERVER_FORWARD_HEADERS_STRATEGY=native`, the setting of D13. `.dockerignore` lets `frontend/` and `caddy/` into the build.
- **The workflow** is renamed from "Deploy backend" to "Deploy". Its steps stay. The registry keeps its name, `tyler-backend`: a new name would be a new AWS resource.

**4. How it is checked.** Both scripts run in CI's "Backend container smoke" job today.

- **`deploy/smoke-test-image.sh`** also starts Caddy in front of the image, in the server's version and with `Caddyfile.server`, under the name `localhost`. It checks:
  - the page is served without a token, and with the `Content-Security-Policy` header;
  - `/api` without a token gets 401;
  - signing in through Caddy passes, which needs D13's setting;
  - Caddy's log does not hold the token.
- **`deploy/test-deploy-on-host.sh`** also checks that a deploy puts the web folder in place, and that a deploy whose backend cannot start brings back the previous web folder with the previous image.
- **Not checked by these:** the real host and its public certificate. That is seen when the server is switched on, which is not part of #123.

**5. What grows with the next feature.** Nothing in the deploy. A new screen, a new file of the page, or a new rule in `caddy/` travels in the two folders. Not covered: a second host, a deploy without a moment of no answer, and a second address for the page.

### PR D

It changes what the chat request holds, and adds one request beside it. The design below was written in step 19. Its four questions were decided as it proposed on 2026-12-07 ([D29 to D32](#q5-to-q8-decided-as-d29-to-d32)), and it stands here as it was proposed (D28). The [execution record](#2026-12-06-pr-d-step-19-the-design) says what in it is the agent's reading.

**How it is today.**

- **The chat request** is `POST /api/agent/chat` with `{ "message": "..." }`. Nothing in it tells a repeat from a new message, so the backend runs every request that arrives.
- **A run saves its exchange only when it succeeded.** A failed run leaves nothing in the conversation, also when it saved a meal first.
- **After a cut-off chat the page reads the conversation.** It takes the message for answered when the conversation ends with the message's words and an answer. So it cannot tell a message that never arrived from one whose run failed, and the same words sent twice in a row look like one message.
- **Java already knows what a run saved.** The session's ledger holds it for every run: nothing, something, or a write whose end is not known. One error text reads it today, the one of `MODEL_ANSWER_UNUSABLE`.

**1. What the chat request holds, and who sends it.**

- **The request becomes `{ "messageId": "...", "message": "..." }`.** The page makes the ID when the user presses Send, with `crypto.getRandomValues`: 32 lowercase hexadecimal characters, the form of the worker's session ID. One press of Send is one ID. A message that was given back and is sent again is a new press, and gets a new ID.
- **The desktop app sends it too.** It uses the same `sendMessage`. So the backend has one way only: a request without an ID, or with one of another form, gets 400 and the name of the field, and no message runs without an ID. Such a request could come from a page that was loaded before this PR was deployed and is still open. The server is not switched on yet (D15), and the desktop app carries its own page.
- **The check goes into a validator.** `ChatRequestValidator`, beside `FoodValidator`, holds it together with the blank-message check that the controller has today.
- **The ID stays in Java.** The worker protocol, `contracts/agent/` and Python do not change.

**2. What a request gets that arrives a second time.**

- **The backend keeps one entry for each ID.** An entry is *running*, *answered* with the reply, or *failed* with the failure and with what the run saved. It changes once, from running to one of the other two.
- **The first request with an ID makes the entry and runs the message,** through the conversation lane as today.
- **A request whose ID has an entry starts no run.** It waits until the entry is no longer running, and then gets what the first request got: the same reply, or the same error with the same status. That is so while the first run waits in the queue, while it runs, and after it has ended.
- **A failed entry stays failed.** A message that failed because the provider has no key fails again under the same ID. The user's next press of Send has a new ID, and runs.
- **The entry is looked up before the queue.** So a repeat takes no place in the queue, and cannot be refused with `WORKER_BUSY` while the first run goes on.
- **The backend does not compare the words.** Only a client that uses an ID twice could send other words with it, and the page makes a new ID for each press.

**3. How long an entry is kept, and whether over a restart (D29).**

- **In memory, the newest 100.** When a new entry would be the 101st, the oldest one that has ended is dropped. One that is still running is never dropped. The number is a named constant and the maintainer's to set. It has to be larger than the number of messages that arrive while one page waits for its answer.
- **Not over a restart.** A backend that starts knows no ID.
- **The backend says how far back its memory goes.** When it has no entry for an ID, its answer to the page's question (answer 4) says for how long it has kept every message it got: since it started, or since the entry that it dropped last was made. A page that sent its message inside that time knows that the message never arrived. A page that sent it before knows only that the backend cannot tell.
- **On the desktop** the page and the backend start and stop together, so a page never asks a backend that started after it.

**4. How the page asks what became of a message.**

- **`GET /api/agent/chat/{messageId}`.** It never starts a run. It does not go through the conversation lane, so it waits behind no other message and takes no place in the queue.
- **It has three answers,** each with status 200:

  | Answer | When |
  |---|---|
  | `{ "state": "answered", "reply": "..." }` | The run ended with an answer, and the exchange is saved. |
  | `{ "state": "failed", "saved": true }`, or `false` | The run ended without an answer, or the message failed before its run started. `saved` says whether something may be saved. |
  | `{ "state": "unknown", "remembersForMs": ... }` | The backend has no entry for this ID. |

- **For a message that still runs, the request waits** until the run has ended, and then gives one of the first two answers. So "still running" is not an answer that the page gets. The page needs the end of the run, and it has no timer that could ask again: `useCutOffRecovery` asks only when the user looks at the page. The wait is bounded as the chat request's is, by the wait in the queue and the run's time limit.
- **`saved` is Java's own record (D30).** It comes from the session's ledger for that run, which picks the text of `MODEL_ANSWER_UNUSABLE` already. It is true when a write was confirmed, and when the end of a write is not known. `PythonWorker` gives it out for a run however it ended: by a failure from the worker, by a time limit, or by the loss of the worker. A message that failed before its run started saved nothing: no key, a full queue, or a wait in the queue that ran out.
- **Anything else is no answer.** A status other than 200, or a body of another form, comes from a proxy or from a backend that is down. The page then knows nothing new, and asks again later.

**5. What the page does.** Both cases go one way.

- **A cut-off chat (#133).** The chat request ended without an answer of the backend's. Today that is a connection that failed, or a request that signing out cancelled. New: an answer that is not the backend's own counts too, such as a 502 or a 504 from a proxy. Every error of the backend carries its JSON error text, also the token filter's 401, and a proxy's error does not.
- **Coming back to a request that still waits (#132).** When the page is shown again while a chat request waits, the page cancels that request, which makes it a cut-off chat. The backend does not notice a dropped request and finishes the run, as [step 13](#2026-12-01-pr-b-steps-10-to-13) showed. The page cancels first and asks afterwards, so the browser cannot send the request again by itself once the page has its answer.
- **Then the page asks,** with the request of answer 4, as soon as it is visible. The message field stays closed until the answer is there, as today.

  | The backend says | What the page does |
  |---|---|
  | answered | Shows the reply, as if the request had not been cut off, and reads the day's records again. |
  | failed, and something may be saved | Says that Tyler could not finish the message, and that some of it may already be saved: check the Calendar before sending it again. The message stays in the conversation on the screen and is not put back in the field. Reads the day's records again. |
  | failed, and nothing was saved | Says that Tyler could not finish the message and that nothing of it was saved. Puts it back in the field: sending it again cannot save anything twice. |
  | unknown, and the message was sent inside the backend's memory | Says that the message did not reach the server. Puts it back in the field. |
  | unknown, and the message was sent before the backend's memory | Reads the conversation and the day's records again, as after every cut-off chat today. Says that the server cannot tell what became of the message, and to check the conversation and the Calendar before sending it again. Puts it back in the field. |
  | no answer | Stays as after a reload that failed today: says so, offers "Try again", and asks again when the page is shown or the network is back. Nothing is given back. |

- **What goes:** `endsWithAnswerTo`, the guess from the text of the conversation. The conversation is read again only in the fifth row.
- **A chat that is answered while the page is away** is not touched: no request waits when the page is shown again.
- **What stays possible (D32):** a chat request that is still on its way when the backend answers "unknown", and arrives after that. It runs, and the page has given the message back. For that the request that was sent first has to reach the backend last.

**6. A given-back message is shown once (#134, D31).** `App` forgets the text as soon as the composer has started with it. A composer that is mounted later starts empty, as it does for every draft today.

**7. The classes, and what grows with the next feature.**

- **Backend:**
  - **`ChatMessageRuns`,** with its interface, is the one new class with state. It holds the entries of answer 2 and the limit of answer 3, and its comment says how an entry changes. `PythonAgentService` runs a message through it, and writes on the entry what the run saved, on the lane's thread, before the next run can start. `AgentController` reads an entry from it for the request of answer 4.
  - **`IAgentService.ask`** takes the ID beside the message.
  - **`ChatRequestValidator`** of answer 1.
  - **`PythonWorker`** gets one method: what the ledger holds for the run that just ended (D30).
- **Page:**
  - **`api.ts`:** `sendMessage` takes the ID and a signal, and a new function asks what became of a message.
  - **`cutOffOutcome.ts`** loses the guess. It gets the table of answer 5 as one function: from the backend's answer, and from how long ago the message was sent, to what the page does.
  - **`useCutOffRecovery`** stays as it is. What it runs changes from reading the conversation to asking about the message.
  - **A new hook in `components/chat/`** holds the message that is under way: its ID, its words, when it was sent, and the handle that cancels its request. So `App` does not grow.
- **What grows with the next feature:** nothing. An entry holds an ID, a state, a reply, a failure and what was saved. It names no tool, no provider and no operation, so the 50th tool adds no line here. Which operations save something stays where it is decided today, in the session's ledger. A new kind of failure adds nothing either: a repeat gets the failure that the first request got, whatever it is.
- **Not covered:** a second endpoint that needs the same guard, and more than one backend on one data volume, which the [deployment guide](../deployment/CLOUD_DEPLOYMENT.md#operating-rules) rules out.

**8. How it is checked.**

- **Backend, over HTTP with the real application and the real worker,** in `AgentPersistenceIntegrationTest`:
  - the same request twice, the second after the first run has ended: one run, one exchange, one food record, and the same reply for both;
  - the same request twice, the second while the first run is held: the same;
  - the same words under two IDs: two runs;
  - the question about a run that is held waits, and then gives the reply;
  - a run that saved a meal and then failed: the question says failed and saved, and the repeat gets the first request's error;
  - an ID that was never sent: unknown.
- **Backend, class by class:** `ChatMessageRuns` (two threads with one ID make one run, the oldest ended entry is dropped and a running one is not, how far back the memory goes), `ChatRequestValidator`, the forms of the controller's requests and answers, and `PythonWorker`'s record for a run that ends by a failure, by a time limit and by the loss of the worker.
- **Page, as UI tests:**
  - a chat request that never ends, with the page taken away and brought back: the page ends with the backend's answer and an open message field. A chat that is answered in the usual way while the page is away is shown as usual;
  - each row of the table of answer 5;
  - the same words twice in a row, of which the second never arrived: the user gets it back;
  - a 502 without the backend's error text as the answer to the chat request: the page asks, and shows no error;
  - a question that gets no answer, and in the fifth row a conversation that could not be read: nothing is given back;
  - the test of #134.
- **Each of these tests is shown to fail without what it checks.**
- **Step 24** tries Chrome through Caddy, and the PR says what was seen. **The PC check** is made on the last commit.
- **Documents:** the developer guide's table of endpoints and its paragraph on a cut-off chat, the messages in [Use Tyler on a phone](../guides/PHONE.md) and what it says about the guess, and the session guide's row for `PythonAgentService`.

### PR D: signing out on the server

It gives each sign-in an ID, and has the server remember the IDs that signed out. The design below was written in step 25, for [#130](https://github.com/phanmi/tyler_agent/issues/130). The maintainer approved it on 2026-12-08 (D36), and decided its three questions as it proposed ([D37 to D39](#q10-to-q12-decided-as-d37-to-d39)). It stands here as it was approved. The [execution record](#2026-12-08-pr-d-step-26-the-server-remembers-who-signed-out) says where the code differs from it.

**How it is today.**

- **The cookie holds the token and nothing else** (D4). Every signed-in browser holds the same value, so the server cannot tell the cookie of a browser that signed out from any other.
- **Signing out only tells the browser to drop the cookie.** The server keeps no record of it.
- **Every cookie request renews the cookie** (D5). The filter puts the renewed cookie on the answer before the request is worked on. So an answer that arrives after a sign-out gives the browser a cookie that the server accepts. The page cancels its own requests to prevent that, and it cannot reach another tab's.

**1. What the cookie holds (Q10).**

- **The token and the ID of the sign-in,** as `<token>.<sign-in ID>`. The server makes the ID at random: 32 lowercase hexadecimal characters, the form of the worker's session ID.
- **`POST /api/session` makes a new ID each time.** Two browsers have two IDs, and so have a browser and a home-screen app where the phone keeps their cookies apart. The tabs of one browser share the cookie, and with it the ID.
- **A renewal keeps the ID.** The filter puts the ID that the request carried on the answer again, for another 90 days.
- **The token stays the proof.** The ID proves nothing by itself. It says which sign-in a cookie belongs to. A new token on the server still signs every browser out.
- **A cookie without an ID is refused.** That is the cookie of a browser that signed in before this change, and it gets the token screen once. Only phones that signed in to a development machine hold one, because the server is not switched on (D15).
- **This changes D4** in one point: the cookie holds the token and the ID of its sign-in, where D4 has the token itself.

**2. How the server remembers a sign-out.**

- **A table of the IDs that signed out,** through a DAO, in a SQLite database of its own in the workspace. The workspace is on the server's data volume, so the table is there after a restart and after a deployment.
- **A copy in memory decides.** The service reads the table once when the backend starts, and the filter asks the copy. So no request waits for the database, and none fails because the database could not be read.
- **A sign-out writes the table first and the copy second.** When the write fails, the sign-out fails with the backend's error and the cookie is not expired. The page then says that the browser is still signed in, as it does today when signing out fails. (The review of PR D changed that sentence, by D41: the page says that the sign-out could not be confirmed, because an answer that is lost after the write leaves a browser that the server has signed out.)
- **An ID is kept for good.** One sign-out adds one row of 32 characters, and nothing removes a row. The token in a cookie has no end, so a cookie with that ID can turn up for as long as the token is the same.
- **The model's file tools cannot reach the database.** The service names it as a file of the application's own (`IApplicationOwnedFiles`).
- **The desktop app gets the empty database too.** It never writes to it, because it signs no browser in.

**3. What the filter and the two endpoints do.**

- **The filter** takes a cookie as before: the token in it must match, and the server's own page must have started the request. New: the cookie's ID must not have signed out. A cookie whose ID signed out gets the same 401 as every refusal, with a log line of its own.
- **That 401 sets no cookie.** An answer that expired the cookie could arrive after the user's next sign-in, and would remove the new cookie.
- **`DELETE /api/session`** records the ID of the cookie that the request carried, and then expires the cookie. A caller that proved the token in the header and carries no cookie has no ID to record, and gets the expired cookie as today.
- **`POST /api/session`** puts a new ID in the cookie, and is otherwise as today.

**4. What becomes of a late answer.** Tab B has a chat under way, and the user signs out in tab A.

1. The filter accepted tab B's request before the sign-out and put the renewed cookie on its answer. That cookie holds the ID of the browser's sign-in.
2. Tab A's `DELETE /api/session` records that ID and expires the cookie.
3. Tab B's answer arrives, and the browser holds the cookie again.
4. The next request with it is refused, because its ID signed out. A request with the cookie as the browser held it before is refused for the same reason.

The same holds for a late answer to the signing-out tab's own request, which is the second case of #130.

**5. What the page does (Q11).** It stays as it is, and keeps cancelling its requests when it signs out.

- **The cancelling no longer keeps a signed-out browser out.** The server does that.
- **It still does one thing.** After a sign-out and a new sign-in, no late answer to this page's own requests can put the old cookie in the place of the new one.
- **The comment in `api.ts`** then gives that reason, and no other code of the page changes.

**6. What stays possible (Q12).** The user signs out and signs in again, and only then the answer arrives to a request that another tab had under way from before the sign-out. The browser then holds the old cookie in place of the new one.

- **Nothing is accepted that should not be.** The server refuses the old cookie, the page shows the token screen, and the user pastes the token once more.
- **The case is new with this design.** Today such an answer sets a cookie that the server accepts, which is the fault that #130 is about.

**7. The classes, and what grows with the next feature.**

- **`AccessTokenCookie`** makes the cookie's value from the token and an ID, and reads the ID from a request's cookie. A value of another form is not the cookie.
- **`ISignInService`, with `SignInService`,** in `service/session`. It makes a new ID, records a sign-out, and says whether an ID signed out. It is the one new class with state, the copy of answer 2, and its comment says how the copy changes: it grows by one ID on a sign-out, after the table has that ID.
- **`ISignOutDAO`, with `SignOutDAOSqlite`,** in `dao/session`, with its SQL under `db/sign_out/`. It adds an ID and reads them all. Its database has a configuration class of its own, and its file name is a setting with a default, as the food and workout databases have.
- **`ApiAccessTokenFilter`** asks the service about the ID of a cookie that it would accept. **`SessionController`** uses the service for the two endpoints.
- **What grows with the next feature:** nothing. The filter has no list of paths, so a new endpoint is covered as it stands. The table grows by a row for a sign-out, and not for an endpoint, a tool or a service.
- **Not covered:** signing a browser out from somewhere else, such as a phone that was lost. That still takes a new token. Also more than one backend on one data volume, which the [deployment guide](../deployment/CLOUD_DEPLOYMENT.md#operating-rules) rules out.

**8. How it is checked.**

- **Over HTTP with the real application and the real worker,** as `AgentPersistenceIntegrationTest` does. The test plays the browser: it holds the cookie that the last answer set.
  - A chat with the cookie is held in its run. `DELETE /api/session` follows, and then the chat's answer. The server refuses the cookie as it was before the sign-out, and the cookie that the late answer set. This is the test that #130 asks for.
  - Of two sign-ins, signing one out leaves the other accepted.
  - A browser signs out, and the application is stopped and started again on the same workspace. The cookie is still refused, and the cookie of another sign-in is still accepted.
- **Class by class:** the DAO against a temporary database, the service, the cookie's value and what is read from it, the filter, and the controller, with a sign-out whose write fails.
- **Each of these tests is shown to fail without what it checks.**
- **In Chrome with two tabs,** through Caddy and against the real backend, on the development machine: the check of [2026-11-29](#2026-11-29-pr-a-the-other-tab-goes-to-130) is made again. It is a check by hand, and CI does not run it.
- **The page's tests** stay as they are, because the page's code does not change.
- **Documents:** the developer guide's lines on the cookie and on signing out, which lose that a request of another tab is not covered, and its settings. [Use Tyler on a phone](../guides/PHONE.md) loses the advice to close Tyler's other tabs first.

## The PC check

This check is mandatory for every PR of this work (D11). It shows that Tyler still runs on a PC as the desktop app, with its local backend. A PR is not ready to merge until all three parts hold on its last commit.

1. **The desktop app is started from the branch on a Windows PC,** as "Desktop development" in the [developer guide](../guides/DEVELOPMENT.md#desktop-development) says. It opens straight into Tyler, with no token screen. Chat, the food calendar, Workouts and Settings are each opened, and one chat message is sent and answered.
2. **CI's "Windows packaged smoke" job passes.** It builds the Windows installer and runs the installed app.
3. **`npm run check` passes** from `frontend/`. It includes the desktop start-up tests.

The PR's Verification section records the three results, and names the Windows version used in the first.

## Steps

### Before any code

| | Step | Needs the maintainer |
|---|---|---|
| 1 | Branch `issue#123` from `main`. | |
| 2 | Write the design for PR A. | Approval |

### PR A: start in a browser and sign in

| | Step | Needs the maintainer |
|---|---|---|
| 3 | **Backend:** add an endpoint that checks the pasted token and sets the cookie (`HttpOnly`, `Secure`, 90 days), and one that signs out. | |
| 4 | **Backend:** make `ApiAccessTokenFilter` accept the cookie as well as the header, renew the cookie on every use, and refuse a cookie request that comes from another website. | |
| 5 | **Frontend:** add a third way to start, beside the desktop app and the Vite development proxy. It calls the page's own origin. The other two start as before. | |
| 6 | **Frontend:** add the token screen with a field the user can paste into and a message for a wrong token, signing out from inside the app, and a return to the token screen whenever the server answers 401. | |
| 7 | **Development machine:** add a Caddy configuration that serves the built frontend over HTTPS with Caddy's local certificate authority, passes `/api` to the backend, and sets the security headers. The backend runs with a fixed access token, because the development launcher makes a new one for each start. | |
| 8 | **Tests and docs:** Java tests for the endpoint and the cookie check, with a request from another website among them. UI tests for the browser start: signed out, a wrong token, the right token, a phone the server stopped accepting, and signing out. A guide to starting Caddy and to installing and removing its root certificate on an iPhone and on an Android phone. The developer guide lists the new endpoints. | |
| 9 | **Check on the phones:** sign in on the Galaxy S25 Ultra in both browsers and on an iPhone, against the development machine. D14 leaves the iPhone out of this step for now. | The check itself |
| PC | **[The PC check](#the-pc-check), mandatory:** the desktop app still runs on a PC with this PR's changes. | |

### PR B: phone layout

| | Step | Needs the maintainer |
|---|---|---|
| 10 | Make Chat, the food calendar, Workouts and Settings fit a phone in portrait, with no sideways scrolling and every control in reach, down to the smallest supported iPhone. | |
| 11 | Keep the on-screen keyboard from covering the chat input. Show no desktop window buttons in a browser. | |
| 12 | Add the manifest, the icons and the tags an iPhone needs, so that Tyler has its own name and icon on the home screen and opens from there without the address bar. | |
| 13 | Handle a chat that is cut off: when the user comes back, load the chat history and the day's records again. Find out what the server does with a run when the phone drops the request, and say it in the PR with how it was checked. | |
| 14 | Write the user docs: which phones and browsers are supported, how to add Tyler to the home screen, how to sign in, and what to do when the token is replaced on the server. This step came in a PR of its own, [#135](https://github.com/phanmi/tyler_agent/pull/135), after PR B was merged. | |
| 15 | **Check on the phones:** the full manual check on the Galaxy S25 Ultra in both browsers and on an iPhone, and the size of the smallest supported iPhone. The PR names the phones, their system and browser versions, and the sizes (FE-09). | The check itself |
| PC | **[The PC check](#the-pc-check), mandatory:** the desktop app still runs on a PC with this PR's changes. | |

### PR C: serving on the server

| | Step | Needs the maintainer |
|---|---|---|
| 16 | Write the design for what a deploy ships. | Approval |
| 17 | Make Caddy on the server serve the built files over HTTPS beside `/api`, with the same security headers as on the development machine: its Caddyfile imports the two shared files in `caddy/`. Start the backend container with the forwarded-headers setting of D13. The page files need no token, and every `/api` request still needs the token or the cookie. | |
| 18 | Make a deploy ship the frontend and the backend together, so that a rollback restores both. Change the Terraform and bootstrap files to match, and update the deployment guide. The [user guide](../guides/PHONE.md) then names this server beside the development machine. | |
| PC | **[The PC check](#the-pc-check), mandatory:** the desktop app still runs on a PC with this PR's changes. | |

### PR D: one chat message, one run

These steps are the agent's draft from the six issues that PR D resolves (D17, D34). The issues have the acceptance criteria. Those of #136 and #137 are the agent's draft, and the maintainer has not confirmed them, but for the first of #136, which D40 decides. Steps 25 to 28 came with D34, and their order is the agent's draft too.

| | Step | Needs the maintainer |
|---|---|---|
| 19 | Write the design for PR D. | Approval |
| 20 | In the backend, run a chat message once however often its request arrives, and let the page ask what became of a message (#132). | |
| 21 | In the page, send what the design asks for with each message. When the user comes back to a chat request that is still waiting, find out from the server what became of the message (#132). | |
| 22 | After a cut-off chat, decide what became of the message from what the server says about that one message, and not from the text of the conversation (#133). The developer guide and the [user guide](../guides/PHONE.md) then lose what they say about the guess. | |
| 23 | Show a message that was given back in the message field once (#134). | |
| 24 | Try through Caddy whether Chrome sends a chat request again when its connection breaks, and say in the PR what was seen (#132). | |
| 25 | Write the design for signing out on the server (#130). It says what becomes of D4, and whether the page's own cancelling of its requests stays. | Approval |
| 26 | In the backend, refuse after a sign-out what the browser held and what a late answer gives it, whichever tab the answer belongs to, and also after a restart. Every other signed-in browser stays signed in (#130). The developer guide and the [user guide](../guides/PHONE.md) then lose what they say about another tab. | |
| 27 | In the food calendar, have a confirmed delete either delete what was confirmed or say that it did not. By D40 it deletes. Read the shown day again after a chat answer that is an error (#136). | |
| 28 | Have the development launcher end when it is stopped while its front server starts, with no server left listening (#137). | |
| PC | **[The PC check](#the-pc-check), mandatory:** the desktop app still runs on a PC with this PR's changes. | |

### For every PR

- [The PC check](#the-pc-check) is made on the PR's last commit. It is mandatory.
- The checks in `CLAUDE.md` are run for every area the PR touches.
- `/code-review` runs on the branch before the PR is opened. The maintainer decides each finding.

## How the steps cover #123

| Criterion in #123 | Steps |
|---|---|
| **Opening the app on a phone** | |
| The app's address opens Tyler in the three browsers. | 5, 7, 17 |
| Tyler can be added to the home screen with its own name and icon, and opens without the address bar. | 12 |
| The first open asks for the token. The right token opens Tyler and is not asked for again. A wrong one is refused. | 3, 6 |
| The user can sign the phone out from inside the app. | 3, 6, and in PR D: 26 for a request from another tab (#130, D15) |
| The app asks for the token again when the server no longer accepts what the phone holds. | 6 |
| **Keeping the token** | |
| The token is in an `HttpOnly`, `Secure` cookie, and not in the browser's storage. | 3 |
| The cookie lasts 90 days, and every use renews it. | 3, 4 |
| A request that a page on another website makes to `/api` is refused. | 4 |
| The token is in no URL and no log. | 3, 6 |
| **Using it** | |
| The four screens work in portrait, down to the smallest supported iPhone. | 10 |
| The on-screen keyboard does not cover the chat input. | 11 |
| No desktop window buttons are shown in a browser. | 11 |
| A chat that is cut off loads the history and the day's records again. | 13, and in PR D: 21 for a request that never ends (#132, D16), 22 for what became of the message (#133) |
| **The server** | |
| The server serves the built frontend over HTTPS on the API's origin, and the page files need no token. | 17 |
| The pages are served with a `Content-Security-Policy` header. | 7, 17 |
| A deploy ships the frontend and the backend together, and a rollback restores both. | 18 |
| **The desktop app** | |
| The desktop app and `npm run dev` work as before, and never show the token screen. | 5, 8, and the PC check of each PR |
| **Checks and docs** | |
| UI tests cover the browser start. | 8 |
| Java tests cover the new endpoint and the cookie check. | 8 |
| The PR says what the server does with a run when the phone drops the chat request. | 13 |
| The PR records the manual check on the real phones. | 9, 15 |
| The size of the smallest supported iPhone is checked. | 15 |
| The docs say which phones are supported, how to add Tyler to the home screen, how to sign in, and what to do when the token is replaced. | 14 |
| The docs say how to serve the app to a phone from the development machine. | 8 |

Steps 27 and 28 cover no criterion of #123. They are in PR D by D34, and #136 and #137 have their criteria.

## What only the maintainer can do

- **Approve the designs,** in steps 2, 16, 19 and 25.
- **Check on the real phones,** in steps 9 and 15. That includes installing the root certificate of Caddy's local certificate authority on each phone.
- **Decide each review finding.**
- **Switch the server on,** after the PRs of this work. #130 is in the last of them, PR D (D15, D34).

## Not known yet

Step 15 was reported as good on 2026-12-03, with no detail. The entries below that name step 15 stay until the maintainer says what was seen.

- **Whether adding Tyler to the home screen from the development machine behaves as it will from the server.** The development machine has a private certificate, and Android may treat such a site differently when it is added to the home screen. Only the phones can show it, once step 12 has added the manifest. The answer decides whether step 15 can be done in full before the server is switched on.
- **How Safari on an iPhone treats the on-screen keyboard.** Chrome on Android makes the page shorter, as the viewport tag asks, from version 108. Samsung Internet is built on the same engine, and whether it does the same is for the check on the Galaxy. Safari does not follow that tag. It moves the page so that the field in use shows, and whether that leaves the chat usable is for the first check on an iPhone. No code was written for Safari without a phone to try it on.
- **Whether a phone leaves a chat request waiting for ever when it puts the page to sleep.** Step 15 finds out, by locking the phone while Tyler answers. The page no longer waits with such a request: since step 21 it gives the request up when it is shown again, and settles the message as after a cut-off chat. That was [#132](https://github.com/phanmi/tyler_agent/issues/132) (D16).
- **Whether a phone's browser sends a chat request a second time by itself.** Chrome on the development machine does so through Caddy when its connection to Caddy breaks, as [step 24](#2026-12-07-pr-d-step-24-chrome-through-caddy) saw. It was not tried on a phone, in Samsung Internet or Safari, or over HTTP/3. The backend runs a message once for each ID, whichever browser sends it twice.
- **What page width the Galaxy reports.** The layout was looked at for 360, 384 and 412 pixels.
- **When an iPhone is checked, and which one.** D14 leaves the iPhone out of step 9 for now. Step 15 asks for an iPhone again.
- **Whether signing in works in Safari on an iPhone.** The sign-in of PR A was run in Chromium on the development machine and in the Galaxy's two browsers, which are built on the same engine. It was run in no Safari.
- **Whether Safari drops the cookie of a request that the page cancelled.** It was tried in Chrome on the development machine only. Signing out no longer relies on it: since step 26 the server keeps a signed-out browser out. The cancelling still keeps a late answer to the page's own requests from putting the old cookie in the place of a new sign-in's (D38).
- **Whether an iPhone accepts Caddy's certificate for an IP address.** Apple's requirements speak only of a name in the certificate. The Galaxy accepted it in step 9. If the iPhone does not, the phones need a name for the machine that they can turn into its address. The first check on an iPhone finds out.
- **What the Galaxy calls the settings for a root certificate.** No page of Samsung's was found for it, so the [phone guide](../guides/PHONE_DEVELOPMENT.md) has Google's names. The guide gets the Galaxy's names when the maintainer gives them.
- **What the browsers call the entries that add Tyler to the home screen.** The [user guide](../guides/PHONE.md) has the makers' names. Google's and Apple's are from their help pages. Samsung's is from a page for developers, because no help page of Samsung's was found for it, and the guide leaves the place of the entry open. Step 15 shows what the Galaxy's two browsers say.
- **Whether Samsung Internet opens Tyler from the home screen without its address bar.** Tyler has a manifest and no service worker. Chrome's list of what a site needs to be installed names no service worker. Samsung's page for developers says that a site whose manifest asks for `standalone` opens without the address bar. Its pages do not say whether the browser wants a service worker as well. Step 15 shows it. Until then the user guide has a line for the case that it does not: add Tyler from Chrome instead. Step 15 replaces that line with what the Galaxy shows.
- **Whether Tyler on the home screen is signed in when the browser is.** No page of Apple's or of WebKit's that was read says whether an iPhone's home-screen app shares Safari's cookies, and nothing was read on it for the Galaxy's browsers. So the user guide says that the home screen can ask for the token once more. Step 15 shows it for the Galaxy, and the first check on an iPhone for Safari.
- **Whether a host exists on AWS.** One that was created before PR C is replaced once, before the first deployment that ships the page (D20).
- **Whether a real host serves the page.** The checks of PR C run Caddy under the name `localhost`, with Docker's default log driver. A host's first boot with `start-proxy-on-host.sh`, the public certificate under `Caddyfile.server`, and the reload's output in CloudWatch are seen only on AWS, when the server is switched on.

## Not part of this work

#123 lists what is left out. In short: native apps and app stores, use without a connection, a layout for a phone on its side and for tablets, accounts, encrypting the files on the server (#81), the desktop app using the server, and switching the server on.

## Execution record

An entry is added here when a step is done.

### 2026-11-26 The plan is set up

This document was written from #123. No code is changed. Step 2, the design for PR A, is next.

### 2026-11-26 Step 2: the design for PR A

The maintainer said "approve the design, start step 3" (D12). On that day this document held the design's six questions and not its answers. The answers under [PR A](#pr-a) were written after the approval, so the maintainer had not read them when approving. Any of them can still change.

### 2026-11-26 Step 3: the sign-in and sign-out endpoints

- **The endpoints:** `POST /api/session` sets the cookie, and `DELETE /api/session` expires it. They are in `SessionController`, and `AccessTokenCookie` makes the cookie.
- **The token:** `ApiAccessToken` now reads the configured token and compares it. `ApiAccessTokenFilter` uses it and behaves as before.
- **Not yet:** the filter does not accept the cookie. That is step 4, so a browser cannot use the cookie until then.
- **Tests:** `ApiAccessTokenTest`, `AccessTokenCookieTest` and `SessionControllerTest` are new. The test of a malformed token moved from `ApiAccessTokenFilterTest` to `ApiAccessTokenTest`, with the code it tests. The new tests were run against a cookie without `Secure`, without the check for a configured token, and with a second `Set-Cookie` header added instead of the first replaced: five of them failed, and they pass on the real code.
- **Checks:** `mvn clean test` passed with 933 tests, 5 of them skipped. The backend was also started from its JAR the way the desktop launcher starts it, and called over HTTP: signing in without a token and with a wrong one got 401 and no cookie, the right token got 204 and the cookie, a request with the token header still worked, signing out got 204 and the expired cookie, and the backend's output did not hold the token.
- **Docs:** the developer guide lists the two endpoints. That was a part of step 8.

### 2026-11-26 Step 4: the filter accepts the cookie

- **The filter:** a request without the token header is let in when it carries the cookie and `SameOriginCheck` finds that the server's own page started it. Each such request sets the cookie again. A request with the header is judged by the header alone.
- **Refusals:** a cookie request from elsewhere gets the same 401 as a request with no token, and its own line in the log.
- **One point of the design changed while it was built:** `Sec-Fetch-Site` decides alone when the browser sends it, and `Origin` is looked at only when it does not. The first text of answer 2 asked for both. A page cannot set `Sec-Fetch-Site`, so `Origin` adds nothing where the browser sends it.
- **Tests:** `SameOriginCheckTest` is new. `ApiAccessTokenFilterTest`, `AccessTokenCookieTest` and `SessionControllerTest` gained the cookie cases, with a request from another website among them. The tests were run against code broken in six ways: no check of where the request came from, no renewal, a cookie that lets a wrong header in, a looser `Sec-Fetch-Site` rule, a looser `Origin` rule, and a second `Set-Cookie` header on signing out. Twelve test cases failed, and they pass on the real code.
- **Checks:** `mvn clean test` passed with 958 tests, 5 of them skipped. The backend was started from its JAR the way the desktop launcher starts it and called over HTTP, and 13 of 13 checks held. The header works as before, also with the `Origin: null` of the desktop window. The cookie is accepted and renewed from the server's own page. It is refused from another website, from an address typed into the browser, with another value, and beside a wrong header. Signing out with the cookie leaves one expired cookie. The backend's output does not hold the token.
- **Found:** behind a proxy, signing in and every write get 403 from the CORS handling. That is [Q1](#q1-decided-as-d13). Step 4 does not change it.
- **Docs:** the developer guide says when the cookie is accepted, and the deployment guide names the cookie beside the header.

Step 5 is next. Q1 has to be decided before step 7.

### 2026-11-26 Step 5: the third way to start

- **What was there already:** a page that is not loaded from a file started without an address and without a token, so it called its own origin. A built page that a web server serves therefore started before this step. Nothing named that way of starting, and nothing tested it.
- **The change:** `startup.ts` names the three ways, `desktop`, `development` and `served`, and tells them apart by how the page was loaded and whether it is a built page. `main.tsx` uses it. Only the desktop app is given an address and a token, as before. `npm run preview` counts as `served`; its proxy adds the token as in development.
- **Not changed:** `vite.config.ts`. The table above named it for this step, and it needed nothing.
- **Tests:** `tests/startup.test.ts` is new, with each of the three ways and the desktop app's two failures. The test of a page that sends no token moved there from `tests/api.test.ts`. Against start-up code broken in two ways, six of its nine cases failed.
- **Checks:** `npm run check` passed: format, lint, types, 104 UI tests, 23 start-up tests, 3 version tests and the build. Each way was also opened in a real Chromium, against the real backend:
  - **Served:** a plain web server served the built page and passed `/api` on without adding a token. The page started and called its own origin, three requests with 401 each. After a sign-in from inside the page with the token in the header, the browser held the cookie as `HttpOnly`, `Secure`, `SameSite=Strict` and host only, and page script could not read it. After a reload the same three requests got 200, with the cookie and without the token header. After signing out, the next request got 401 and the browser held no cookie.
  - **Desktop:** the built page was loaded from a file with the repository's preload script. Its three requests went to its own backend with the token header and got 200, and no cookie was sent or set.
  - **Development:** the launcher that `npm run dev` runs was started, and the address Vite printed was opened. The requests went to the page's own origin and got 200, and the page sent no token header.
- **What these do not show:** the served check ran over plain HTTP on 127.0.0.1, which Chromium treats as secure. It does not stand in for the check with Caddy over HTTPS in step 9, and it does not meet Q1. The desktop check is not the PC check: it used a hidden window and not the app itself.

Step 6 is next.

### 2026-11-26 Step 6: the token screen and signing out

- **A change to the backend came first.** The backend already answered 401 when a model provider rejects its API key, so the page could not take every 401 for "sign in again". The filter's own 401 now carries `WWW-Authenticate: TylerToken`, and no other 401 does.
- **The token screen:** `TokenScreen` asks for the token in a password field, as the provider key forms do. It trims what was pasted, checks that it is 64 characters of `0` to `9` and `a` to `f`, and sends it once in the header. A wrong token, a value that cannot be a token and an unreachable server each get their own message, and what was entered stays in the field. The page keeps the token in that field only.
- **Who shows what:** `SessionGate` shows the token screen or the app on a served page, and always the app in the other two ways of starting. `useSession` owns whether the browser is signed in.
- **The start:** a served page starts as if signed in and asks the backend nothing about it, so a browser that signed in before opens the app with no extra request. The first refusal brings up the token screen. On a browser that is not signed in, the app's frame therefore shows for a moment before the token screen.
- **A refusal that comes late:** an answer to a request sent before a sign-in does not sign the browser out again. On a slow connection a start-up request can be answered after the user has signed in.
- **Signing out:** Settings has a "This browser" card with a Sign out button, on a served page only. When the server cannot be reached, it says that the browser is still signed in.
- **After signing in, the app is started afresh,** so it loads its data again. Text that was being typed when the server stopped accepting the browser is lost.
- **Tests:** `tests/session/SessionGate.test.tsx` is new and runs the real API module against a stand-in for the backend. It covers a browser that is not signed in, one that still is, the right token, a wrong one, a malformed one, a second submit, an unreachable server, a server that stopped accepting the browser, a 401 of another kind, a late refusal, signing out, a sign-out that cannot reach the server, and the two other ways of starting. Against code broken in seven ways, ten test cases failed. `ApiAccessTokenFilterTest` and `ApiKeyExceptionHandlerTest` check the new header and its absence.
- **Checks:** `mvn clean test` passed with 958 tests, 5 of them skipped. `npm run check` passed: format, lint, types, 119 UI tests, 23 start-up tests, 3 version tests and the build. The page was then used in a real Chromium against the real backend:
  - **Served:** a browser that is not signed in got the token screen, at the size of a phone and with no sideways scrolling. A wrong token and a malformed one each got their message. The right token opened the app, with one request to `/api/session`, the token in no address and on no other request, the cookie `HttpOnly`, `Secure` and `SameSite=Strict`, and nothing in the page's storage or markup. A reload opened the app without asking. Sign out in Settings brought the token screen back, left no cookie, and the next request got 401.
  - **Desktop and development:** both opened the app, showed no token screen, and offered no Sign out in Settings.
- **Also done here:** the UI tests that step 8 lists. What is left of step 8 is the guide to Caddy and its root certificate, which needs step 7.
- **Docs:** the developer guide says what the served page does and names the new header.

Step 7 is next. It needs Q1 decided first.

### 2026-11-27 Step 7: Caddy on the development machine

- **Q1 was decided first.** Asked before the step began, the maintainer chose A, forwarded headers (D13).
- **The Caddy files** are in `caddy/`:
  - **`site.caddy`** serves the built frontend and passes `/api/*` to the backend. Every answer gets three headers: the policy `default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`. The page itself also gets `Cache-Control: no-cache`, so a phone uses a new build on its next open. A path that is no file gets 404, not the page.
  - **`logging.caddy`** removes `X-Tyler-Token` from Caddy's log.
  - **`Caddyfile.development`** imports both, takes the address from `TYLER_SITE_HOST`, and has Caddy's own certificate authority sign the certificate.
- **The launcher:** `npm run phone` builds the frontend, starts the backend, and starts Caddy in front of it. It is a third mode of `scripts/dev.cjs`, beside `npm run dev` and `npm run preview`, and `scripts/phone-front.cjs` holds what is its own.
  - **The fixed token** comes from `TYLER_ACCESS_TOKEN`. `startBackendProcess` takes a token from its caller for this. Without one it makes a new token for each start, as before, and it still never uses a token that is only in the environment.
  - **The backend** gets `--server.forward-headers-strategy=native` (D13) and still listens on this machine only.
  - **Caddy** gets the address, the built frontend and the backend's address, and not the token.
  - **A missing or malformed setting** stops the launcher before anything starts, with a message that names it and never shows the token.
- **One point of the design changed while it was built:** answer 6 said one shared file. There are two, because Caddy takes a log setting only in its global options.
- **Found while building:**
  - **Caddy logs a request's headers with every error.** With the backend down, a sign-in put the token into Caddy's log. Caddy hides the cookie headers itself, and not a header of ours. The filter in `logging.caddy` is the answer, and answer 4 says so now.
  - **Caddy does not set `X-Forwarded-Port`, and passes on one that a client sends.** The backend believes that header. `site.caddy` sets it. Without that line, a site on a port other than 443 got 403 for every sign-in and write.
- **Not decided by the maintainer,** and open to change:
  - The token comes from the environment and is kept in no file.
  - Starting Caddy does not put its root certificate into this machine's trust store (`skip_install_trust`); `caddy trust` does it by hand.
  - The text of the policy, `no-referrer`, and `no-cache` on the page.
  - No `Strict-Transport-Security` header. On a development machine it would force HTTPS on every port of that name for as long as it says. PR C can decide it for the server.
  - The folder `caddy/`, the command `npm run phone` and the variable `TYLER_SITE_HOST`.
- **Tests:** `tests/electron/phone-front.test.cjs` and `tests/electron/dev-launcher.test.cjs` are new, and `backend-process.test.cjs` gained the caller's token. The helper that runs a real launcher up to its backend call moved from `relative-paths.test.cjs` to `support/run-launcher.cjs`, and both tests use it. Against launcher code broken in sixteen ways, at least one test failed each time.
- **Checks:** `npm run check` passed: format, lint, types, 119 UI tests, 51 start-up tests, 3 version tests and the build. No Java or Python changed, so their checks were not run again. Caddy 2.11.9, the version the server runs, found the configuration valid and formatted. Then the real launcher, the real backend, that Caddy with the repository's configuration and a real Chromium were run together, once with a name on port 443 and once with an IP address on port 8443. 43 of 43 checks held both times:
  - **The launcher** called `caddy run` with the development configuration, and gave Caddy the three settings and not the token. When its front server stopped, it stopped the backend and ended.
  - **The files:** the page, its script and its style sheet came with the headers above, an unknown path got 404, and no path led out of the built frontend.
  - **Q1:** a sign-in as the page sends it got 204 and the cookie, and a write with the cookie passed. Forwarded headers that a client sent itself changed nothing. A write from another website was refused, and its preflight got 403.
  - **Chromium:** the certificate came from Caddy's own authority for the name, and for the IP address. The page opened on the token screen with its styles, a wrong token got its message, and the right token opened the app. Over real HTTPS, Chromium kept the cookie under its `__Host-` name as `Secure`, `HttpOnly`, `SameSite=Strict` and host only, for 90 days. A write passed, a reload opened the app, and Sign out left no cookie. The token screen, the app and Settings broke no rule of the policy. An inline script, an inline style and a call to another site were each blocked.
  - **The log:** Caddy's output never held the token. With the backend down, a sign-in got 502, and the line Caddy logged held neither the token nor its header, and showed the cookie as hidden. With an access log turned on for the check, the same held.
  - **The same checks against a broken configuration:** without the log filter, the token was in Caddy's log. Without the forwarded port, signing in got 403 on port 8443, and on port 443 for a client that sent a port of its own.
  - **The other two modes:** `npm run dev` and `npm run preview` were started and opened in Chromium, and worked as before.
- **How the check differs from a phone:**
  - Caddy listened on this machine only, so that Windows asked nothing and nothing outside could connect. It had no redirect from port 80.
  - The launcher started a stand-in that had the real Caddy validate the launcher's call, and the check started the real Caddy itself.
  - Chromium was told the name's address, and trusted the certificate by a check of its chain against Caddy's root, not by an installed root.
  - So a phone on the network, the root certificate on a phone, the name a phone can open, and the Windows firewall are all left to step 9.
- **Caddy is not installed on the development machine.** The check used a copy of the release in a temporary folder. Step 9 needs it installed.
- **For step 8:** the guide has to say that Windows asks once whether Caddy may accept connections, that ports 80 and 443 must be free unless the address names another port, where the root certificate is, and what `caddy trust` and `caddy untrust` do. No CI job runs Caddy, so nothing checks the files in `caddy/` on a pull request.
- **Docs:** the developer guide has the command, the two variables, the folder, and what a proxy in front of the backend must do.

Step 8 is next. What is left of it is the guide to the root certificate on the phones.

### 2026-11-27 Step 8: the guide for a phone

- **What was left of the step** was the guide. The Java tests came with steps 3 and 4, the UI tests with step 6, and the endpoints were in the developer guide since step 3.
- **The guide** is [docs/guides/PHONE_DEVELOPMENT.md](../guides/PHONE_DEVELOPMENT.md). It goes from installing Caddy to removing the root certificate again:
  - Installing Caddy, making the token once, and choosing the address.
  - Starting, and letting Windows Firewall pass Caddy.
  - The root certificate: where Caddy keeps it, that only `root.crt` is copied, and that `root.key` never leaves the machine.
  - Installing, trusting and removing the root on an iPhone, and installing and removing it on an Android phone.
  - Opening Tyler on the phone, this machine's own browser, what to do when the check is over, and what to check when it does not work.
- **Other docs:** the developer guide points to the guide and no longer repeats its commands, the documentation index lists it, and `Caddyfile.development` names it.
- **A note of step 7 was wrong.** It said ports 80 and 443 must be free unless the address names another port. Port 80 is needed either way, and the guide says so.
- **Checked by running Caddy 2.11.9 on the development machine,** listening on that machine only:
  - **The certificates:** the root is valid for 3600 days, the intermediate for 7 days and the site's certificate for 12 hours. The site's certificate names the site, as a name or as an IP address, and is marked for use by a server. That meets what Apple's page asks of a certificate for a name.
  - **Port 80:** Caddy answers plain HTTP there with a redirect to HTTPS, also to another port when the address names one. With port 80 held by another program, Caddy ends with a `bind` error.
  - **`caddy trust`:** Caddy's admin address gives out the root while installing it is switched off, which is where that command takes it from.
  - **The messages** the guide quotes are the launcher's own.
- **Taken from the makers' pages:** the iPhone steps from three of Apple's support pages, the Android steps from Google's page and a note in Android's developer pages, and Caddy's install methods, folders and commands from Caddy's documentation and from the help of the program itself. The winget package was looked up and exists.
- **Not done, so not known to work as written:**
  - No step was followed on a phone. Step 9 is where that happens.
  - `caddy trust` and `caddy untrust` were not run, because they change the machine's trust store.
  - The firewall question was not seen, because the step 7 check avoided it on purpose. The firewall and network-profile steps are from how Windows works, and Caddy's install page says the firewall may need a rule.
  - Caddy was not installed with any of the three package managers.
- **Not found:** a page of Samsung's with the Galaxy's menu names. The guide gives Google's names and says that the search of Settings finds the entries. This and two more questions for step 9 are under [Not known yet](#not-known-yet).
- **On the development machine, Windows has the network as `Public`.** The guide's firewall step covers that case. It has to be dealt with before step 9.
- **Checks:** no code changed. Every relative link in the docs was checked, and the eight outside links of the guide opened.

Step 9 is next. It is the maintainer's check on the phones.

### 2026-11-29 Step 9: the check on the Galaxy

- **The maintainer made the check on the Galaxy,** in Chrome and in Samsung Internet, against the development machine. `npm run phone` served Tyler there, and the phone had Caddy's root certificate. The maintainer reported:
  - Both browsers opened Tyler without any issue.
  - A wrong token was refused.
  - Tyler was still signed in after the browser was closed and opened again.
  - Sign out brought back the token screen.
- **What that settles:**
  - **Samsung Internet accepts a root certificate that the user installed,** as Chrome does. This was a question under [Not known yet](#not-known-yet).
  - **An IP address works as the address on the Galaxy.** `TYLER_SITE_HOST` was the machine's IP address, and Caddy made its certificate for it.
  - **Signing in works from a real phone over the network,** with the forwarded headers of D13 and the cookie over HTTPS.
- **Seen on the development machine during the check,** not reported by the maintainer:
  - Caddy 2.11.9 was installed with winget.
  - Windows had the network as private, and its firewall had rules that allow Caddy on private networks.
  - So the guide's steps for installing Caddy, the network and the firewall led to a set-up that works.
- **Two things stopped the start, and the guide has a line for each now:**
  - **PowerShell refused to run `npm`,** because the machine does not allow script files. `npm.cmd run phone` started it.
  - **The token variable did not hold a token.** The launcher's message gave its length, 11 characters, and nothing started. That is the length of the placeholder text in the start commands.
- **The maintainer's remark on the layout:** it looks very dense, like on a PC. The phone shows the desktop layout, with the sidebar beside the content and the calendar panel beside the chat. The page has the tag that tells a phone to use its own width, so nothing of PR A is at fault. Step 10 makes the layout.
- **Not checked, or not given:**
  - **The iPhone.** No check was made on one.
  - **Version numbers.** Asked afterwards, the maintainer named the phone as a Galaxy S25 Ultra with the newest system version and the newest versions of both browsers, kept so by automatic updates. No version number was given.
  - **The Galaxy's names for the certificate settings,** and whether the guide's Android steps were followed as written.

- **The iPhone is left out for now (D14).** Told that no check was made on an iPhone, the maintainer said to ignore the iPhone: none is at hand, and the Galaxy is enough at the moment. This is read as putting the check off. The iPhone stays a supported phone (D6), and [Not known yet](#not-known-yet) lists what its check has to show.

Step 9 is done as far as D14 asks. The PC check and the review are next, and then PR A is opened.

### 2026-11-29 Before PR A: the PC check, the checks and the review

- **The PC check, part 1.** Asked to start the desktop app from the branch with `npm run electron`, open the four screens and send one chat message, the maintainer reported that it runs and works. The PC has Windows 11 Home, build 26300. This was before the review, so it has to be repeated if a finding changes the app's code.
- **The PC check, part 3, and the other checks:**
  - `mvn clean package` ended with `BUILD SUCCESS`: 958 tests, no failure, no error, 5 skipped. The skipped ones are in the file sandbox and provider key tests, which this work does not touch.
  - `npm run check` passed: format, lint, types, 119 UI tests, 51 start-up tests, 3 version tests and the build.
  - Caddy 2.11.9, installed on the development machine, found the three files in `caddy/` valid and formatted.
  - No Python changed, so the Python checks were not run.
- **The PC check, part 2,** CI's "Windows packaged smoke" job, runs when the PR is open.
- **`/code-review` ran on the branch** and made seven findings. Each was checked against the code, and each can happen as described. The maintainer decides each:
  1. **Signing out can be undone by a request that is still under way.** The filter renews the cookie on every cookie request, a chat among them, and that answer can arrive after the answer to signing out.
  2. **`npm run preview` shows Sign out,** and it leads to a token screen that takes any well-formed token, because the preview's proxy holds the real one.
  3. **A browser that keeps no cookies** gets the token screen back after the right token, with no message.
  4. **`npm run phone` prints `Caddy serves Tyler at`** as soon as the Caddy process exists, also when Caddy then fails to start.
  5. **On Windows, a token variable written in small letters reaches Caddy's environment.** The launcher reads the variable in any case and removes it in capitals only. Tried in Node: the child process got the value.
  6. **FE-10 in the frontend standards** still says that `apiFetch` sends the per-launch token on every request.
  7. **The status 401 is a bare number** in the two new places that compare with it.
- **The maintainer asked for the PR to be opened first,** with the findings shown as comments on it. So PR A is opened with the seven findings undecided and none of them fixed.

### 2026-11-29 PR A: the seven findings are decided

PR A is [#125](https://github.com/phanmi/tyler_agent/pull/125). Each finding is a comment on a line of it, with its options.

- **The PC check, part 2.** On the PR as it was opened, CI's "Windows packaged smoke" job passed. "Build and test" and "Backend container smoke" passed too.
- **A second review.** An automated review of the PR as it was opened looked through all seven findings and confirmed each. It rated finding 1 as blocking and the other six as minor. For finding 1 it asked for more than was proposed: a fix in the backend, because cancelling in the page does not cover a request from another tab.
- **The decision.** The maintainer decided each finding as it was proposed. For finding 1 that was after the second review's reply, so the backend stays as it is.

What was done for each finding:

1. **Signing out cancels the page's requests.** `apiFetch` gives every request the signal of one `AbortController`. `signOut` aborts it and puts a new one in its place, and then sends `DELETE /api/session`. A request with a signal of its own is cancelled by either.
   - **Added to what was proposed:** `signOut` cancels a second time when the backend has answered. That covers a request begun while the answer was on its way, such as a tap on another screen. Its answer would set the cookie again in the same way. This addition is the agent's. The maintainer was told of it and then asked for the changes to be committed, with no word on it.
   - **A failed sign-out** leaves the page signed in, with the requests from before it cancelled. A cancelled chat shows `Error: Cancelled because this browser signed out`.
   - **Tried in a real browser.** In Chrome 158 on the development machine, a stand-in backend sent the renewed cookie with a slow answer, as the filter does. Without cancelling, the browser held the cookie again once the slow answer had arrived, after signing out had removed it. That is the finding. With cancelling, the browser did not get the cookie back. The stand-in spoke plain HTTP on `localhost`, not HTTPS through Caddy.
   - **Not covered:** a request that another tab has under way. Its answer can still set the cookie again after signing out. #123 says that after signing out "the phone holds nothing the server accepts". Told of this limit, the maintainer said to tick that criterion in the PR. That this counts the criterion as met with the limit known is the agent's reading. No issue is opened for the other tab.
   - **A browser needs `AbortSignal.any` for this,** which Chrome has from version 116 and Safari from version 17.4.
2. **`npm run preview` shows Sign out: not fixed.** The developer guide says so and says why it is of no use there.
3. **A browser that keeps no cookies:** the phone guide's troubleshooting table has a row for it.
4. **The launcher's line** is now `Starting Caddy for https://<the address>`, in the launcher and in the phone guide.
5. **The token variable in small letters:** `caddyEnvironment` leaves the token out under every spelling of the variable's name.
6. **FE-10** has the proposed wording.
7. **The status 401** is `UNAUTHORIZED_STATUS` in `api.ts`, used in both places. The older bare `500` in `isInvalidSettingsFile` was not part of the decision and is unchanged.

- **Tests.** Two UI tests are new, for finding 1, and the launcher test for Caddy's environment now runs for both spellings of the name. Each was shown to catch its bug: with the first cancel taken out, with the second taken out, with the aborted controller left in place, with a caller's own signal dropped, with the page's signal dropped for a request that has its own, and with the token removed in capitals only, a test failed each time.
- **Checks.** `npm run check` passed: format, lint, types, 121 UI tests, 52 start-up tests, 3 version tests and the build. No Java and no Python changed, so those checks were not run.
- **The PC check, made again.** Findings 1 and 7 changed `api.ts`, which the desktop app uses for every request, so the check was due again.
  - **Part 1:** asked to start the desktop app from the branch again, the maintainer reported the check done, with no detail beyond that. That it covered the four screens and one chat message, as part 1 asks, is the agent's reading.
  - **Part 2** runs when the changes are on the PR. Its result is in the PR's list of checks.
  - **Part 3** is the `npm run check` above.

### 2026-11-29 PR A: the other tab goes to #130

- **The PC check, part 2, on the fixes.** With the three commits of the fixes on the PR, CI's "Windows packaged smoke" job passed. "Build and test" and "Backend container smoke" passed too.
- **The automated review ran again,** on the PR with the fixes.
  - It found the six minor findings fixed or documented.
  - It raised finding 1 once more, as its only finding, for a request from another tab. The page's cancelling cannot reach such a request, so it called #123's sign-out criterion "not met as written".
  - It asked for the order of signing out and renewing to be kept on the server, or by something as reliable between tabs, and for a test with two pages.
  - Two of its launcher tests could not run in its own environment. CI ran them, and they passed.
- **The finding was checked in a real browser, and it is valid.** It is the limit that the entry above lists as not covered. The check ran in Chrome 158 on the development machine, with two tabs and a stand-in backend that sends the renewed cookie with a slow answer, as the filter does:
  1. Tab A signed in and opened tab B. Tab B sent a slow request.
  2. Tab A signed out. The browser's next request came without the cookie.
  3. The answer to tab B's request arrived. The browser's next request came with the cookie again.

  The stand-in spoke plain HTTP on `localhost`, and no phone was used.
- **The maintainer was given three ways on:**
  1. keep PR A as it is and open a follow-up issue for signing out on the server, which was proposed;
  2. fix it in PR A, with a design first and then work on the backend;
  3. leave it unfixed, with no issue.
- **The decision is the first (D15).** The maintainer gave it by repeating the proposal, which ended with fixing the case before the server is switched on. That this last part belongs to the decision is the agent's reading.
- **[#130](https://github.com/phanmi/tyler_agent/issues/130) is open:** "Sign out on the server, so a late answer cannot undo it".
  - It asks for a design first, and for the test with a second page that the review asked for.
  - Its candidate gives each sign-in an ID of its own in the cookie, and the server remembers the IDs that signed out. That would change D4.
  - The candidate and the issue's acceptance criteria are the agent's drafts. The maintainer has not confirmed them.
- **On the PR,** the decision is a reply in the review's thread on `api.ts`. The description links #130 under the sign-out criterion. The criterion stays ticked, as the maintainer asked before #130 was opened. Nothing was said about the tick after that, so keeping it is the agent's reading.
- **The PC check.** This entry's commit changes this document and nothing else, so the maintainer was not asked to make part 1 again. That part 1 stands as it was made after the fixes is the agent's reading. Part 2 runs again on the commit.

### 2026-12-01 PR B: steps 10 to 13

PR A was merged on 2026-11-30, and the maintainer asked for the coding of PR B to start. That is read as steps 10 to 13, the steps that are code. Step 14, the user docs, and step 15, the check on the phones, are still to do. The reading is the agent's.

The branch `issue#123` was brought up to `main`, and PR B goes on from there.

**Step 10: the phone layout**

- **A page 700px wide or narrower takes one column,** with the navigation below the screen. The components and the document are the same as on a desktop window. Each style sheet rearranges its own part in a media rule.
- **The chat screen** has the field and Send in one row, with the field two lines high. The hint about the keyboard's keys is hidden. The food calendar starts closed and takes the chat's place while it is open, with a **Back to chat** button. A message being typed is still there on the way back.
- **Workouts and Settings** stack their cards. Fields have 16px text, because iOS Safari zooms the page for a smaller one. The small Delete buttons are larger.
- **A fault of the stacked Workouts screen is fixed.** Below 900px the two cards shared the page's height, half each. The lower half of the calendar was out of sight, and the exercises ran out of their card. This was there before PR B, for a narrow desktop window too. Each card is now as tall as its content, and the page scrolls.
- **Choices that the maintainer has not confirmed:**
  - the width of 700px;
  - the navigation as a bar at the bottom;
  - the calendar in the chat's place, and not as a fourth entry in the navigation;
  - pulling a list down no longer reloads the page (`overscroll-behavior`).
- **Looked at in Chrome 158** on the development machine, headless, with the built page and a stand-in backend:
  - at 375 by 667 for the smallest iPhone, at 360 by 780, 384 by 824 and 412 by 891 for the Galaxy, and at 375 by 330 for a page with the keyboard up;
  - on eight views at each size: the chat, the calendar at its top and bottom, a confirmation, Workouts at top and bottom, Settings at top and bottom;
  - a script measured each view: the page does not scroll sideways, nothing sticks out of the screen, every control is on the screen or can be scrolled to, and no field has text under 16px. All 40 passed, and the pictures were looked at;
  - at 820 and 1200 wide the same script found the desktop layout as it was.
- **Not done:** nothing was looked at on a phone. The page width that the Galaxy reports is not known, so three were tried.

**Step 11: the keyboard and the window buttons**

- **The viewport tag asks for a shorter page while the keyboard is up** (`interactive-widget=resizes-content`), so the chat field stays above it. The shell's height is the page's, where it was `100vh`: on a phone `100vh` is the page with the browser's bars hidden.
- **The same tag has `viewport-fit=cover`,** and the navigation keeps clear of the system's bar with `env(safe-area-inset-bottom)`.
- **The title bar shows its three window buttons in the desktop app only.** A page in a browser has the title alone, and the phone layout hides the bar.
- **Not tried:** a desktop Chrome has no on-screen keyboard, so a shorter page stood in for it. Safari does not follow the tag, and [Not known yet](#not-known-yet) says what that leaves open.

**Step 12: the home screen**

- **`frontend/public/` has the manifest and the icons,** and `index.html` links them. The manifest makes Tyler a standalone, upright app, named "Tyler Agent" and "Tyler" for short.
- **`caddy/site.caddy` changed in two ways.** Caddy sent the manifest with no `Content-Type`, so the file now names it. The manifest and the icons keep their names from build to build, so they are sent with `Cache-Control: no-cache`, like the page.
- **The desktop package leaves `frontend/public/` out,** because the build has copied its files into `dist/` already.
- **Choices that the maintainer has not confirmed:** the two names, the icon (a white T on the app's pink), and the app's background colour for the manifest's two colours.
- **How the icons were made:** `icons/icon.svg` is the drawing. Chrome rendered it to the PNG files, and rendered the same drawing with square corners for the full-bleed ones.
- **Checked** through this repository's `Caddyfile.development`, with Caddy 2.11.9 over HTTPS and a real Chrome: the manifest was read with no error, Chrome reported no reason against installing, and the security policy blocked nothing. Caddy's root certificate was installed nowhere, and the browser was told to accept the certificate.
- **Not done:** Tyler was added to no phone's home screen. The orientation in the manifest is for Android, and the agent's understanding is that an iPhone ignores it.

**Step 13: a chat that is cut off**

- **What the server does with a run when the phone drops the request:** it finishes the run and saves it. The run does not belong to the request's thread, and nothing tells that thread that the client has gone. A read of the history that arrives meanwhile waits for the run, because chat and history share one queue. It waits for 30 seconds at most.
- **How that was checked:** a new test, `runWhoseClientDroppedTheRequestFinishesAndAWaitingHistoryReadReturnsIt` in `AgentPersistenceIntegrationTest`. It runs the real application over HTTP with the real Python worker. The chat request goes out on a bare socket, the socket is closed while the run is held, and the history read is shown to wait and then to return the saved exchange. The food record is saved once.
- **What the page does:**
  - `sendMessage` reports a failed connection as `ConnectionLostError`, apart from a refusal by the backend and from a request that signing out cancelled.
  - The chat shows no error. It reads the conversation and the day's food records from the server again as soon as the page is visible, and adds a line that the connection was lost.
  - The composer stays closed until that read has succeeded. A failed read is tried again when the user comes back to the page, when the browser reports the network back, or on **Try again**. No timer tries it.
- **Choices that the maintainer has not confirmed:**
  - the desktop app does the same when its backend cannot be reached, where it showed `Error: Failed to fetch` before;
  - the wording of the line and of the failed state;
  - the Send button reads "Send" and not "Thinking..." while the composer is closed for this.
- **Checked in Chrome 158** with a stand-in backend that saves the exchange and then breaks the connection, once before any answer and once in the middle of the answer's body. Both times the page showed the saved conversation and the line, with no error and the composer open again.
- **Found on the way, and not part of this step:** when the stand-in broke a connection that Chrome had used before, Chrome sent the chat request again by itself, and the stand-in got the message three times. The page cannot see this. Against the real backend it would run the message more than once, and a meal could be recorded twice. It was seen over plain HTTP on `localhost` only. Whether it happens through Caddy is under [Not known yet](#not-known-yet). No issue is opened for it.
- **Not covered:** a request that never ends is not noticed. Nothing was tried on a phone.

**Tests and checks**

- **The UI tests went from 121 to 139.** The new ones are in `tests/layout/TitleBar.test.tsx`, `tests/app/ChatCalendar.test.tsx`, `tests/app/ChatCutOff.test.tsx` and `tests/homeScreen.test.ts`, with more in `tests/api.test.ts` and `tests/food/FoodCalendar.test.tsx`.
- **Each was shown to catch its bug.** 23 parts of the code and of the manifest were broken in turn, and a test failed each time. The first run found one break that no test caught: a failed reload that is not tried again when the user comes back. A test was added for it.
- **The Java test** pins what the backend does already. No fix came with it, so there was nothing to take out.
- **`npm run check` passed:** format, lint, types, 139 UI tests, 52 start-up tests, 3 version tests and the build.
- **`mvn test` ended with `BUILD SUCCESS`:** 959 tests, no failure, no error, 5 skipped.
- **Caddy 2.11.9** found the three files in `caddy/` valid and formatted.
- **No Python changed,** so the Python checks were not run.
- **The developer guide** has the phone layout, the home screen and the cut-off chat.
- **Still to do:** steps 14 and 15, the PC check, and `/code-review`.

### 2026-12-01 Before PR B: the review, and the PR is opened

The maintainer asked for the work to be committed and pushed, and for a PR. Steps 14 and 15 and part 1 of the PC check are not done, so the PR is opened with them still to come, and it says so.

- **One claim was corrected first.** The viewport comment, the developer guide and this document said that Chrome and Samsung Internet both follow `interactive-widget=resizes-content`. A lookup confirmed it for Chrome on Android from version 108, and that Safari does not follow it. For Samsung Internet nothing was found beyond its being built on Chrome's engine, so the three places now say that.
- **Chrome sending a request again is known behaviour.** Chromium's developers say that Chrome retries a request, a POST too, on a connection it had used before that breaks before any answer. That fits what the check of step 13 saw.
- **`npm run check` passed again** after the comment in `index.html` changed: 139 UI tests, 52 start-up tests, 3 version tests and the build.
- **`/code-review` ran on the branch** and made nine findings. Each was checked against the code, and each can happen as described. The maintainer decides each, so none is fixed, and each is a comment on the PR with its options:
  1. **A message that the server never got disappears after a cut-off.** The reload replaces the conversation with the server's, and the composer was emptied when the message was sent. So the text is gone, and the line says the connection was lost "while Tyler was answering". Before step 13 the message stayed on the screen with an error under it.
  2. **A chat can run twice on the server** when the browser sends the request again by itself. The request carries nothing by which the backend could know a repeat. This was there before PR B.
  3. **A browser without `AbortSignal.any` cannot load the provider settings.** `apiFetch` calls it whenever a caller passes a signal of its own, and the settings do. That is Safari before 17.4 and Chrome before 116. From PR A.
  4. **The food calendar is not read again after an answer that recorded a meal.** Only the reload after a cut-off reads it again. This was there before PR B.
  5. **A chat that signing out cancelled shows an error** when signing out then fails, and the error invites sending the message again, though the server finishes the run. From PR A.
  6. **In the phone layout, an answer that arrives while the calendar is open stays out of sight** after "Back to chat". The chat is scrolled to its end while it is hidden, which does nothing, and not again when it shows.
  7. **A page that becomes narrower than 700px while the calendar is open shows the calendar in the chat's place.** The choice is made once, when the page opens. The way back is the "Back to chat" button.
  8. **The composer's placeholder still names `Ctrl + Enter` on a phone.** The phone layout hides the hint line for that reason, and the placeholder was left.
  9. **Only the bottom of the screen is kept clear of the system's bars.** The comment in `index.html` speaks of all sides. A phone on its side gets the desktop layout under the notch. D7 leaves a phone on its side unsupported.
- **The review also asked about the Workouts style sheet.** Step 10 changed how the Workouts cards stack below 900px. That is layout for #123, whose criteria name the Workouts screen. It is not part of the workout tooling of #126 to #129, where no agent writes code. The maintainer is told, so that the line is theirs to draw.

### 2026-12-02 PR B: the nine findings are decided

PR B is [#131](https://github.com/phanmi/tyler_agent/pull/131). Each finding is a comment on it, with its options.

- **The PC check, part 2.** On the PR as it was opened, CI's "Windows packaged smoke" job passed. "Build and test" and "Backend container smoke" passed too.
- **A second review.** An automated review of the PR as it was opened listed the nine findings again, with ratings of its own, and added one:
  - **A chat request that never ends.** Step 13 acts when the request fails. A request that a phone leaves waiting keeps the screen at "Thinking...", with the composer closed, and nothing is read again. The record of step 13 has this as not covered, and [Not known yet](#not-known-yet) asks whether a phone does it.
  - **What the review asks for:** the page acts when the user comes back, whatever became of the request, or it gives the request a time limit.
  - **Checked against the code:** the finding holds. The reload starts only in the `catch` of `handleSend`. #123 ties the reload to the user coming back, and the code ties it to the request failing. That a supported phone leaves a request waiting was not shown, by the review or by the agent.
  - **The options given:** A, cancel the request when the user comes back and read the conversation again, which also cuts a chat that was doing well. B, read the conversation beside the waiting request. C, find out on the Galaxy in step 15 first. D, leave it to #132, where an ID for each message lets the page ask the server about that one message. C was proposed.
  - **The maintainer chose D (D16).** Nothing was changed for it in PR B, and #132 has the case.
- **The decision on the nine.** The maintainer decided each of the nine findings as it was proposed.
- **The Workouts style sheet.** The maintainer was told of the question above and gave no word on it.

What was done for each finding:

1. **A message that got no answer goes back into the composer.** After the reload, `App` looks at the end of the server's conversation. The backend saves a message together with its answer. So when the conversation does not end with the cut-off message and an answer, the text goes back into the composer, and the line under the conversation says that Tyler did not answer it. When it does, the line is the one from step 13.
   - **How the text gets there:** the composer owns its draft, so `App` mounts a new composer that starts with the text. The composer is closed while the reload runs, so the draft that is replaced is empty.
   - **The wording is the agent's.** The option said that Tyler "did not get" the message. The line says that Tyler "did not answer" it, because a message whose run failed on the server did arrive, and the page cannot tell the two apart.
   - **Two limits:** a message sent twice in a row with the same words counts as answered. And the backend answers with an empty conversation when it cannot read the saved one, which the page would take for a message without an answer.
2. **A chat that the browser sends twice** is [#132](https://github.com/phanmi/tyler_agent/issues/132), with a design first. Nothing changed for it in PR B.
3. **A browser without `AbortSignal.any`** gets a controller of the request's own, which the caller's signal and signing out both abort. A browser that has `AbortSignal.any` uses it as before.
4. **The food calendar reads its day again after each answer.**
   - **Not part of the decision, and not done:** an answer that is an error from the backend. Its run may have recorded a meal before it failed.
5. **A chat that signing out cancelled is treated as cut off.** `sendMessage` reports both as `ChatCutOffError`, which was named `ConnectionLostError`. A chat request has no signal of its own, so a cancelled one was cancelled by signing out. When signing out then fails, the page reads the conversation again.
   - **The page's words are unchanged,** so it says "The connection was lost" in this case too.
6. **In the phone layout the chat goes to its end when it comes back from the calendar.** Beside the chat, closing the calendar scrolls nothing, as before.
7. **A page that becomes narrower than 700px with the calendar open: not fixed.** The way back is on the screen.
8. **The placeholder is "Write a message..."** in both layouts. On a desktop window the hint line under the field still names the keys.
9. **The page keeps clear of the top and the sides** with `env(safe-area-inset-*)`. The navigation keeps clear of the bottom, as before. The values are zero where the system draws nothing over the page.
   - **The rule is on the page's root, where the option named the shell.** The token screen is outside the shell, and the root covers both. This is the agent's choice.

- **Tests.** The UI tests went from 139 to 146. The new ones are in `tests/app/ChatCutOff.test.tsx`, `tests/app/ChatCalendar.test.tsx` and `tests/session/SessionGate.test.tsx`, and the test of a request with its own signal in `tests/api.test.ts` now runs with and without `AbortSignal.any`. The test for finding 5 goes through the real sign-out: a chat is under way, signing out fails, and the page shows the saved conversation and no error.
- **Each was shown to catch its bug.** 19 parts of the fixes were broken in turn, and a test failed each time.
- **Findings 8 and 9 have no test of their own.** One is a text and the other a style rule. They were looked at in a browser.
- **Looked at in Chrome 158** on the development machine, headless, with the built page and a stand-in backend:
  - at 375 by 667, with safe areas of 47 at the top, 34 at the bottom, and 11 and 13 at the sides, set through Chrome's DevTools protocol. The chat and the token screen began 47 below the top and stayed 11 and 13 inside the sides, and the navigation had 34 under its entries;
  - with no safe areas, at that size and at 1200 by 800, the root had no padding and nothing had moved;
  - the script of step 10 measured the 40 views again, and all passed.
- **Not done:** nothing was looked at on a phone.
- **Checks.** `npm run check` passed: format, lint, types, 146 UI tests, 52 start-up tests, 3 version tests and the build. No Java and no Python changed, so those checks were not run.
- **The PC check.** `api.ts` and `App.tsx` changed, and the desktop app uses both. Part 1 has not been made for PR B yet, and is made on its last commit. Part 2 runs when the changes are on the PR. Part 3 is the `npm run check` above.

### 2026-12-02 PR B: the second review, and PR D

- **The PC check, part 2.** On the PR with the fixes for the nine findings, CI's "Windows packaged smoke" job passed. "Build and test" and "Backend container smoke" passed too. The run started about half an hour after the push, because GitHub's Actions had an outage.
- **The automated review ran again on the fixes.** It found the fixes for findings 3, 4, 5, 6, 8 and 9 in place, named the request that never ends again, and added two findings. Both are in the fix for finding 1:
  - **Finding 11: the text of the conversation cannot tell what became of a cut-off message.**
    - A run can save a meal and then fail, and the backend then saves no exchange. The page gives the text back and says that Tyler did not answer, and sending it again records the meal twice. The backend's own tests pin such runs, in `AgentPersistenceIntegrationTest`. With the connection up, the backend's error warns to check the Calendar before sending again, and the page's line after a cut-off does not.
    - The same words sent twice in a row, when the second message never arrived, count as answered, and the second message is lost.
  - **Finding 12: a message that was given back shows in the message field again** after it was sent and the user came back to Chat from another screen. `App` keeps the text after the composer has taken it.
- **Checked against the code:** both hold. The lost message of finding 11 and finding 12 were each run as a UI test, which was not kept. The double meal of finding 11 follows from the code and from the backend's tests, and was not run from end to end.
- **What went wrong before:** the proposal for finding 1 said that giving the text back cannot record a meal twice. That is not so for a run that saved a meal and then failed. The record above names two limits of the fix, and not this one.
- **The decision.** The maintainer found PR B good as it is, and asked for new issues. Finding 11 is [#133](https://github.com/phanmi/tyler_agent/issues/133) and finding 12 is [#134](https://github.com/phanmi/tyler_agent/issues/134). Nothing changed for them in PR B.
- **PR D (D17).** Asked whether #132, #133 and #134 are done before the server is switched on, the maintainer said to target a new PR D for them.
  - **[The split](#the-split) has PR D,** [Designs to approve first](#designs-to-approve-first) has what its design answers, and [the steps](#pr-d-one-chat-message-one-run) are 19 to 24.
  - **The agent's reading:** PR D is a PR of this work, so the server is switched on after it. The place of PR D before or after PR C is not set. The steps of PR D and the questions for its design are the agent's draft from the three issues.
- **The developer guide** names the two faults where it describes the cut-off chat, with their issues.
- **The threads and the description.** Each of the twelve findings has a reply in its thread on the PR with what was decided and done, and the PR's description has the decisions.
- **A third review,** of the commit with this entry, found one thing. The developer guide still said that the read makes the message's fate known, beside the two faults that show it does not. The guide now calls the comparison a guess and lists how it goes wrong. The comment in `cutOffOutcome.ts` says the same as the guide did, and was left as it is.
- **Still to do in PR B:** steps 14 and 15, and part 1 of the PC check on its last commit.

### 2026-12-02 Step 14: the user docs

PR B was merged on 2026-12-02, and the maintainer asked for step 14 to start. CI's three jobs had passed on PR B's last commit, "Windows packaged smoke" among them. The branch `issue#123` was brought up to `main`. Step 14 changes documents only, and comes as a PR of its own.

- **The user guide is new:** [Use Tyler on a phone](../guides/PHONE.md), in `docs/guides/`.
  - It has the four things that #123 asks of the docs: the supported phones and browsers, adding Tyler to the home screen, signing in, and what to do when the token is replaced on the server.
  - It also says how to sign out, how to remove Tyler from a phone, where the data is, what is in another place than in the desktop app, and what Tyler says when a chat is cut off.
- **Other documents:**
  - The README has a short section "On a phone" that leads to the guide, and "Your data" says where a phone's data is.
  - The documentation index has a row for the guide.
  - The developer guide and the guide for serving to a phone link to it.
- **Where the wording comes from:**
  - **Tyler's own screens:** the messages are quoted from the code, in `TokenScreen`, `SignOutCard`, `App` and `cutOffOutcome.ts`.
  - **Chrome:** Google's help page "Use web apps", and Chrome's page for developers for what a shortcut does.
  - **Safari:** Apple's page "Turn a website into an app in Safari on iPhone".
  - **Samsung Internet:** a page of Samsung's for developers. No help page of Samsung's was found for adding a page to the home screen.
- **Nothing was tried on a phone.** The steps for the three browsers are the makers', not the agent's own. [Not known yet](#not-known-yet) has three new entries for what only a phone can show.
- **Choices that the maintainer has not confirmed:**
  - a guide of its own, and not a longer README;
  - the guide names the development machine as the server a phone can use, and no other. Step 18 adds the server;
  - the guide tells the user about the two faults of the cut-off chat (#133) and about the other tab when signing out (#130), each with what to do meanwhile. These lines go when the two issues are done, and step 22 says so for #133;
  - the iPhone is in the guide as a supported phone (D6), with Apple's steps. Nothing of it was tried on an iPhone (D14).
- **Checks:** every relative link in the 42 markdown files was followed, 500 in all, and none is broken. No code changed, so no tests were run.
- **Not reported to the agent:** whether step 15, and part 1 of the PC check on PR B's last commit, were made.

### 2026-12-02 Step 14: the PR, and its reviews

The maintainer asked for the docs to be committed and pushed, and for a PR. It is [#135](https://github.com/phanmi/tyler_agent/pull/135).

- **Checks on the PR's first commit:** `npm run check` passed, and CI's three jobs passed.
- **`/code-review` ran twice.**
  - **The first run compared the branch with a local `main` that was behind.** So it read the code of PR B again, and not the documents. It made six findings in that merged code. They are in one comment on the PR, each with options and a proposal.
  - **The second run read the documents.** It found the quoted messages the same as in the code, and made five findings, all nits. Each has a comment on its line with options and a proposal.
  - **None of the eleven is decided.**
- **The automated review of the PR added three findings:**
  - **P1: the guide told the user to send a message again from the text of the conversation alone.**
    - For a message with the same words as the one before it, the guide said to send it again when the conversation shows the words once.
    - The conversation looks the same when the later message arrived, and the server saved a food from it and then failed. Sending it again then records the food twice.
    - The maintainer passed this finding on. The guide now says that neither of Tyler's two lines is certain, and to look at the Calendar or at Workouts and to send again only what is missing there.
  - **P2: "Nothing is lost" when the token is replaced.** It is finding 4 of the second run, and waits with it.
  - **P3: the entry above says that no tests were run, and `npm run check` ran after it was written.** The maintainer answered "ignore" in its thread, so that entry stays as it is.
- **What went wrong:** the first form of the guide gave advice for a case that [#133](https://github.com/phanmi/tyler_agent/issues/133) describes as one the text cannot settle. It is the second time that this work took the text of the conversation for more than it shows: the proposal for finding 1 of PR B did the same.

### 2026-12-02 Step 14: a second review, and the findings are decided

The fix for P1 was pushed, and CI's three jobs passed on it. The automated review read that commit.

- **Its new P1: the Calendar and Workouts do not show everything that a message can save.**
  - The chat can also write a text file in the workspace (`writeFile`). A message that added lines to a file and then failed leaves nothing on either screen. "Send again only what is missing there" would then add the lines twice.
  - Checked against the list of operations in [AGENT_OPERATIONS.md](../architecture/AGENT_OPERATIONS.md): three of them write, for food, for a workout plan and for a file. The finding holds. It was not run.
  - The review also found that the guide's first sentence on a lost connection still said that the server saves the answer, without the condition that the run succeeds.
- **The review took its earlier P3 for settled** by the entry above.
- **The maintainer decided: "all as proposed".** This is read as three things: fix the new P1, take option A for the five findings on the documents, and take the proposal for each of the six findings in merged code. The reading is the agent's.
- **What the user guide says now:**
  - **A lost connection.** Do not send the message again before looking at what it may have saved. The guide names the three kinds of things and where to look. For a file that is the chat itself: ask Tyler to show the file. Then: nothing of it is there, so send it again; a part is there, so ask only for what is missing; it cannot be told, so do not send it again.
  - **Finding 1.** The token screen's table has a row for `Failed to sign in (HTTP 502)`.
  - **Finding 2.** Tyler "is made to open" without the address bar. The steps for Samsung Internet say to add Tyler from Chrome if it opens with the address bar. Step 15 replaces that line with what the Galaxy shows.
  - **Finding 3.** The label under the icon is Tyler, and the install dialog and the list of apps can say Tyler Agent.
  - **Finding 4, and the review's P2.** Everything that the server has saved is kept. A message that was being typed is gone.
- **Finding 4 differs from option A in one point, and the maintainer has not seen it.** Option A said that a message sent just as the token screen appeared "was not sent".
  - That holds for a message that comes with the old token: the server refuses it.
  - It does not hold for a message that Tyler was working on when the server was started with the new token. That one can have saved something.
  - So the guide names both, and sends the reader to the section on a lost connection.
- **Finding 5** is in [The split](#the-split) and in step 14's row above.
- **The six findings in merged code:**
  - **C1 and C5** are [#136](https://github.com/phanmi/tyler_agent/issues/136), to be fixed together in a small PR of their own. Its acceptance criteria are the agent's draft.
  - **C4** is [#137](https://github.com/phanmi/tyler_agent/issues/137), with low priority. Its acceptance criteria are the agent's draft.
  - **C3** is added to [#130](https://github.com/phanmi/tyler_agent/issues/130).
  - **C6** is added to [#133](https://github.com/phanmi/tyler_agent/issues/133), with one more criterion, drafted by the agent. #133 also got a note that a workout plan and a file are affected as a meal is.
  - **C2** was [#134](https://github.com/phanmi/tyler_agent/issues/134) already.
- **What went wrong:** the fix for the first P1 named two screens for what a message can save, from memory. The list of operations has three writes. A list of what the chat can change is to be taken from that list.
- **Checks:** every relative link in the 42 markdown files was followed, and none is broken. No code changed. Nothing was tried on a phone.

### 2026-12-03 Step 15: the check on the Galaxy

PR #135 was merged on 2026-12-03, after a third automated review that found nothing. The maintainer then made the check of step 15.

- **The steps the maintainer was given:**
  - In Chrome and in Samsung Internet: open the address and sign in, with a wrong token first. Look at the four screens upright. Tap the message field and see that the keyboard does not cover it. Record a food and delete it. Add Tyler to the home screen and open it from there. Sign out.
  - Once: lock the phone while Tyler answers. Cut the connection while Tyler answers. Start the server with another token.
  - Part 1 of the PC check.
- **The maintainer reported:** "all looks good", and said to mark step 15 as a success.
- **Step 15 is taken for done on the Galaxy.** This is read as D14 applied to step 15: the check is made on the Galaxy alone. The reading is the agent's.
- **Not given:**
  - The versions of the phone's system and of its two browsers, and the page width that the Galaxy reports.
  - What the two browsers call the entries that add Tyler to the home screen, and the name in the install dialog.
  - Whether Samsung Internet opened Tyler from the home screen without the address bar.
  - Whether Tyler on the home screen asked for the token again.
  - What the phone showed after it was locked while Tyler answered.
  - Whether "all looks good" includes part 1 of the PC check, and the Windows version used for it.
- **So the user guide keeps its guesses** in these places. [Not known yet](#not-known-yet) keeps the entries.
- **Still open in #123:** the check on an iPhone, and the size of the smallest supported iPhone. Both need an iPhone, or a decision.
- **Seen on the development machine during the set-up,** not reported by the maintainer:
  - The machine's connection was a wired one, and Windows had it as public. The connection's name was not `Wi-Fi`, so a command with that name failed. The [phone guide](../guides/PHONE_DEVELOPMENT.md) now has the command that makes a connection private, with the name taken from Windows.
  - The address was the machine's IP address, as in step 9.

### 2026-12-03 Step 16: the design for PR C

The maintainer said to go to the next step. That is read as step 16, the next step of the plan. The reading is the agent's.

- **The design is under [PR C](#pr-c),** written from the Terraform files, the bootstrap script, the deploy workflow and its two scripts, the `Dockerfile` and the `caddy/` folder.
- **It waits for approval.** It has three questions, which are under [Q2 to Q4](#q2-to-q4-decided-as-d19-to-d21) since they were decided: how the page reaches the host (Q2), who starts Caddy (Q3), and the address that a phone opens (Q4). Each has a proposal.
- **Not tried:** nothing of the design was run.
- **Read for it:** Caddy's pages on its API and on its command line. A configuration that fails to load leaves the old one running, and `caddy reload` does what the API's load does. The pages do not say what the command reports when the load fails. The deploy script relies on that, so step 17 tries it.
- **Not known to the agent:** whether a host exists today. Q3 says what the proposal means for one.

### 2026-12-05 Steps 17 and 18: the server serves the page

The maintainer approved the design on 2026-12-05, in the words "approve the design, all as proposed" (D18 to D21). Steps 17 and 18 were then done together, because they change the same files.

- **The image** (`Dockerfile`, `.dockerignore`):
  - A new stage builds the frontend with Node 22, the release that CI builds it with.
  - The image has the web folder, `/app/web`: `frontend` with the built files, and `caddy` with the repository's `caddy/` folder.
  - It sets `SERVER_FORWARD_HEADERS_STRATEGY=native`, the setting of D13.
- **Caddy's configuration** is `caddy/Caddyfile.server`. It imports the two shared files, and takes the server's name, the folder of the built files and the backend's address from the three variables that `Caddyfile.development` has. It has no certificate authority of its own.
- **Starting Caddy** is a new script, `deploy/start-proxy-on-host.sh`. It mounts `/opt/tyler`, sets the three variables, and writes the configuration that answers 503 until the first deployment.
- **The host** (`bootstrap.sh.tftpl`, `host.tf`): the first boot runs that script, with the options that Caddy had before: the two ports, the log driver, and the data volume for the certificate.
- **The deployment** (`deploy/deploy-on-host.sh`) does the five steps of the design, and rolls back as the design says. It also:
  - refuses a host that has no web folder, before it changes anything;
  - stops before the old backend is stopped when the image has no web folder;
  - sends what `caddy reload` prints to Caddy's own output, and so to CloudWatch, because the script's output is public.
- **The workflow** is named "Deploy". Its steps are unchanged.
- **The checks** are in the two scripts that the design names. Both start Caddy through `start-proxy-on-host.sh`, and share a few lines in `deploy/proxy-test-support.sh`. They take Caddy's version from `host.tf`.
- **The docs:**
  - The [deployment guide](../deployment/CLOUD_DEPLOYMENT.md) has what the image holds, how the page is served, the steps of a deployment, and what the two scripts check.
  - The [AWS setup](../../infra/aws/README.md) says when a host has to be replaced, and how to read and to replace the token.
  - The [developer guide](../guides/DEVELOPMENT.md) names `Caddyfile.server`, and says which starts of the backend get D13's setting.
  - The [user guide](../guides/PHONE.md) names a server on AWS beside the development machine.

**Where the code differs from the design:**

- **Starting Caddy is a script of its own,** and not lines in the bootstrap script. Terraform puts the script's text into the bootstrap script, so `host.tf` passes one more value than before, where the design said the same values.
  - The reason: the bootstrap script runs once, on a host's first boot, so a mistake in it shows only on AWS, and mending it means replacing the host again. As a file of its own, the two test scripts run the same lines in CI.
- **The deployment test checks more than the design names:** a host without a web folder, a second deployment that replaces the page, and a rollback when Caddy does not load the configuration. The last is the trial that the design left to step 17.
- **`site.caddy` got a comment,** that no timeout is set for the backend's answer. It was in the bootstrap script, beside the configuration that is now this file.
- **Two descriptions in Terraform** now name the page, those of `api_url` and `api_subdomain`. No resource changes.

**Tried on the development machine,** with Caddy 2.11.9 for Windows, which is the host's version, and a scratch data folder:

- **What `caddy reload` reports.** It ends with an error when the configuration has a mistake in it, and when the configuration is well formed and cannot be started. In both cases the old configuration answered afterwards.
  - In the second case the cause was a port that another program held. The one request sent right after the failed load got no answer, and the next ones did. Caddy's documentation says "without downtime".
- **`Caddyfile.server`,** over plain HTTP on a scratch port:
  - The placeholder answered 503 with "Tyler is not deployed yet".
  - After the web folder was replaced and Caddy loaded the configuration, the page came with the three security headers and `Cache-Control: no-cache`, and the manifest with its type.
  - With no backend there, a request to `/api` that carried a token got 502. Caddy's log had the request, and not the token.
  - Without the import of `logging.caddy`, the log had the token. So the smoke test's check of the log can fail.
- **`caddy validate`** accepts `Caddyfile.server`, and `caddy fmt --diff` changes nothing in it. Validating with the name `localhost` made a certificate authority in the scratch data folder. No Windows trust store had it afterwards. The developer guide now says so.
- **The bootstrap script** was rendered with Terraform in a scratch folder, with made-up values. `bash -n` accepts the result. With a stand-in for `docker`, it ran the `docker run` line that is wanted.
- **`terraform validate`** accepts a scratch copy of the Terraform files, and rejects it when `host.tf` does not pass the script's text. `terraform fmt -check` passes.
- **`deploy-on-host.sh`** was run with stand-ins for `docker`, `aws`, `curl`, `flock` and `mountpoint`. This shows the script's own flow, and nothing about Docker or Caddy. In eight cases it did what the design says:
  - a host without a web folder, and an image without one;
  - a first deployment over the placeholder, and a second one;
  - a backend that does not become healthy, with and without a previous image;
  - a Caddy configuration that does not load;
  - folders left behind by a deployment that was cut off.
- **The frontend was built** from a clean copy of only the files that the Docker build gets, with npm 10. It gave the same file names as the build in the working copy.
- **`npm run check` passed,** which is part 3 of the PC check: 146 UI tests, 52 start-up tests, 3 version tests and the build.

**Not run:**

- **The image was not built, and neither test script was run.** The development machine has no Docker. CI's "Backend container smoke" job runs both on a PR.
- **Nothing was run on AWS.** `terraform plan` was not run: the Terraform folder of this working copy is not initialised.
- **Reading and replacing the token** as the AWS setup now says. The two commands are taken from what the deployment script does on every deployment.
- **Whether the new checks fail without what they check** was shown for the log filter only, and with Caddy alone. It was not shown for signing in without D13's setting, nor for a rollback that leaves the new page in place.
- **Parts 1 and 2 of the PC check.** This PR changes nothing that the desktop app runs.

**A possible change, not made.** The deployment could have Caddy load the new configuration before it stops the old backend. A configuration that does not load would then cost no moment without the backend. The design has the other order, and it was approved, so the code follows it. The suggestion is the agent's.

### 2026-12-06 Before PR C: the review, and the PR is opened

The maintainer asked for the work to be committed and pushed, and for a PR.

- **Two commits** went to the branch: the PowerShell line of the phone guide, and steps 17 and 18 with this record.
- **`/code-review` ran on the branch** and made eight findings. Each was checked against the code, and each can happen as described. The maintainer decides each, so none is fixed, and each is a comment on the PR with its options:
  1. **A deployment that is cut off between the two moves of the web folder leaves the host without one.** The next deployment then refuses the host and says to create it again, where moving the previous folder back would mend it. The time between the two moves is very short. A rollback has the same gap, and a longer one, between removing the new folder and moving the previous one back.
  2. **When the deployment test fails, it does not print Caddy's log.** The line that should print it sends the log's stream to nowhere. So a reload that fails in CI cannot be explained from CI's output.
  3. **A host whose Caddy container is not running gets its backend stopped,** and the deployment then says that Caddy did not load the configuration. The script does not look for the container before it stops the backend. This happens, for example, when the first boot could not pull Caddy's image: the placeholder is written before the container is started.
  4. **A Caddy configuration that does not load costs a moment without the backend.** This is the order of the approved design, and the record of steps 17 and 18 has it as a possible change. The review adds a third way: check the new configuration before the backend is stopped.
  5. **Every deployment leaves an unused Docker volume on the host.** The image declares `/data` as a volume, so the container that the web folder is copied out of gets one, and removing the container keeps it. The smoke test does the same.
  6. **The test that a deployment refuses a host without a web folder passes without the refusal.** Without it the deployment fails a little later, for another reason, and the test asks only whether it failed.
  7. **The new checks were not shown to fail without what they check.** The record of steps 17 and 18 says so. `CLAUDE.md` asks for it, and it needs Docker.
  8. **The smoke test copies the web folder out of the image with its own three lines,** which repeat the deployment script's. The deployment script is sent to the host as one file, so it cannot share a helper.

### 2026-12-06 PR C: the findings are decided, and the other review

PR C is [#138](https://github.com/phanmi/tyler_agent/pull/138).

- **The PC check, part 2.** On the PR as it was opened, CI's "Windows packaged smoke" job passed. "Build and test" and "Backend container smoke" passed too. That was the first run of the image build and of the two test scripts, and the job's log has the two refusals, two deployments and both rollbacks.
- **The maintainer decided the eight findings,** with "A" under findings 1 to 3 on the PR, and then for all in the words "fix the comment as all as proposed". For the other review they said to read its comments "and fix them if valid".

| | Finding | Decision | What was done |
|---|---|---|---|
| 1 | A deployment that is cut off between the two moves leaves the host without a web folder. | A | A deployment starts with `recover_web_folder`: when the web folder is missing and the previous one is there, it puts that one back. `restore_previous_web` now moves the failed folder away and removes it last, so a stop on its way leaves the same state. |
| 2 | The deployment test does not print Caddy's log. | A | `print_container_log` is in `proxy-test-support.sh`, and both test scripts use it. |
| 3 | A host whose Caddy is not running gets its backend stopped. | A | `require_running_proxy` refuses such a host before anything is pulled or changed. |
| 4 | A configuration that does not load costs a moment without the backend. | C (D22) | Caddy loads the new configuration while the old backend still runs. When it does not load, `keep_previous_version` puts the web folder back and ends the script, and the backend is not touched. |
| 5 | Every deployment leaves an unused Docker volume. | A | `docker rm --volumes`, in the deployment script and in the smoke test. The clean-up of the two test scripts does the same. |
| 6 | The test of a refusal passes without the refusal. | A | `check_refuses_to_deploy` looks for the reason in what the deployment printed, for each refusal. |
| 7 | The new checks were not shown to fail. | A | Shown in CI on a throwaway branch. See below. |
| 8 | The smoke test repeats the deployment script's copy. | A: won't fix | The deployment script is sent to the host as one file, so it cannot share a helper. |

- **The other review** was an automated one, of the PR as it was opened. Four of its five findings are findings 1, 2, 5 and 6 above. It asked for two things more in them, and both were done: a test for a deployment that was cut off, and a check that the deployments leave no volume behind. Its fifth finding is new:
  - **A rollback that says more than it did.** When Caddy did not load the previous configuration again, the script printed a line about it, went on, and ended with "the previous version was restored".
  - **Checked against the code:** it holds. How it can happen, as the agent sees it: Caddy stops between the two loads, which a small host short of memory can do to it while the new backend starts, or the previous `Caddyfile.server` was changed on the host.
  - **Fixed:** `restore_previous_web` fails when the load fails, and `roll_back` then says that the rollback is not complete, whether or not the previous image came back.
  - **Not done, and why:** the review also asked that a rollback checks the page and `/api` through Caddy before it says "restored". A load that succeeded is Caddy's own word that it runs the configuration, and a deployment does not change the network between Caddy and the backend. The script would also need the host's public name, which it does not have. A deployment that succeeds has no such check either. This is the agent's judgement, made because the maintainer asked for the valid findings to be fixed.
- **The deployment test has five new checks:**
  - a Caddy that is stopped is refused, and the backend that ran before still runs;
  - an image whose configuration does not load leaves the backend's container the same one;
  - a deployment after one that was cut off rolls back to the previous page;
  - a rollback over a damaged previous configuration says that it is not complete;
  - the deployments leave no Docker volume that nothing uses.
- **Tried on the development machine:** `bash -n` on every script in `deploy/`. The deployment script ran with stand-ins for `docker`, `aws`, `curl`, `flock` and `mountpoint` in fifteen cases: the eight of the first record, and seven for the changes above. This shows the script's own flow, and nothing about Docker or Caddy.
- **CI on the fixes:** "Build and test" and "Backend container smoke" passed. The job's log has one line for each new case: the stopped Caddy refused, the configuration that did not load with the backend not touched, the previous web folder put back after a cut-off, and the rollback that is not complete.
- **Shown to fail** (finding 7). A throwaway branch, the PR's branch with one commit on top, had a CI job for each thing to break. A job broke one thing, built the image, ran the two scripts, and passed only when the scripts' last failure had the expected words. Its draft PR was [#139](https://github.com/phanmi/tyler_agent/pull/139), which is closed, and the branch is deleted. Each job's log was read:

| What was broken | The check that failed, as the scripts printed it |
|---|---|
| Nothing | None: both scripts passed. |
| The image without `SERVER_FORWARD_HEADERS_STRATEGY` | `signing in through Caddy returned HTTP 403` |
| `Caddyfile.server` without the import of `logging.caddy` | `Caddy's log holds the access token` |
| `site.caddy` without the `Content-Security-Policy` header | `Caddy served the page without a Content-Security-Policy header` |
| `restore_previous_web` does nothing | `Caddy serves another image's page: HTTP 404 for the marker file, and not 200` |
| No `require_data_volume` | `a deployment to a host without the data volume mounted did not say: /var/lib/tyler is not mounted` |
| No `require_web_folder` | `a deployment to a host without a web folder did not say: /opt/tyler/web is missing` |
| No `require_running_proxy` | `a deployment to a host without a running Caddy did not say: the caddy container is not running` |
| No `recover_web_folder` | `Caddy answered HTTP 404 for the page`, after the deployment refused the host |
| The old order: the backend is stopped before Caddy loads | `the backend was started again for a Caddy configuration that does not load` |
| A rollback does not say that Caddy's previous configuration did not load | `a deployment whose rollback cannot load Caddy's previous configuration did not say: the rollback is not complete` |
| `docker rm` without `--volumes` | `the deployments left Docker volumes behind that nothing uses` |

- **Two things that these runs showed besides:**
  - A deployment test that fails prints Caddy's log, with the reason of the load that failed. That is the fix of finding 2 at work.
  - What `caddy reload` prints inside the container does reach Caddy's own log. That could not be tried without Docker.
- **Not shown to fail:** the two checks that were there before this work and that it only moved, and the check that `/api` through Caddy needs the token. Taking the token check out of the backend would break the checks before it too.
- **Still not run:** anything on AWS, and part 1 of the PC check.

### 2026-12-06 PR C: the review of the fixed head

The automated review looked at PR C again, after the fixes and after the record of them. It had two findings. The first was posted about ten minutes before the record above was pushed, and the agent did not read the PR's comments again before the push. So the record above ends as if the review were finished, which is the second finding.

- **Finding 1: a deployment that is cut off after Caddy loaded the new page is not mended.** Since D22, Caddy loads the new page while the old backend still runs. A deployment that is stopped after that, and before it ends, leaves the new web folder in place and the previous one beside it. `recover_web_folder` did nothing then, because it looked only for a missing web folder.
  - **Checked against the code:** it holds.
  - **How it can happen:** the host starts again, or the script is killed, between the load and the end of the deployment. That is up to about three and a half minutes: the 30 seconds that a container gets to stop, and the 3 minutes that a new one gets to answer.
  - **What went wrong then:** the next deployment removed the previous web folder, which held the last page known to work, and took what the stopped deployment had left as its rollback target. If it failed too, it restored a page and an image that never ran together, or a version that never became healthy, and said "the previous version was restored".
  - **What is not new:** a deployment that is stopped between stopping the old container and starting the new one leaves the host without a backend until the next deployment. The script on `main` has the same gap.
  - **The options:** A, mend it at the start of the next deployment. B, also undo it at once with a trap in the script, which covers only a script that is ended politely. C, won't fix in this PR, with a line in the guide and a follow-up issue. The agent proposed A.
  - **Decided:** A, in the words "A, fix it, commit and push, reply to the comments" (D23).
- **Finding 2: the record leaves finding 1 out.** It holds, for the reason above. This entry is the fix.
- **What was done for finding 1:**
  - **A web folder names its image.** A deployment writes the image's name into the web folder that it copies out of the image.
  - **`recover_cut_off_deployment` replaces `recover_web_folder`.** A previous web folder at the start means that the last deployment did not end. The script puts that folder back in place of whatever is there, and has Caddy load it. It does so after it has checked the host, so a host that it refuses is still not changed.
  - **A rollback goes to the image that the previous web folder names.** It went to the image of the container on the host. After a deployment that was cut off, that container can be the stopped deployment's, or missing.
  - **`stop_backend` does nothing on a host without a backend container.** The script no longer asks the container for its image.
- **What stays as it is:** between a deployment that was cut off and the next one, the host is as it was left. It can serve the new page beside the old backend, or have no backend. Nothing on the host acts by itself. The workflow fails when the host does not report a success, and the deployment guide says to run the deployment again.
- **#123's criterion** is "A deploy ships the frontend and the backend together, and a rollback restores both." The review counts it as not met because of finding 1. As the agent reads it, the criterion holds for a deployment that runs to its end, and with this fix also for the rollback of a deployment that follows one that was cut off. The time in between is in the point above, and D27 later made it the designed behaviour. The tick of the criterion in #123 is the maintainer's.
- **The deployment test has one new check, which runs at two points.** It kills a deployment: the test's stand-in for `docker` kills the script when it comes to a named Docker command. Then it deploys an image that cannot start, and looks for the page and the image from before the deployment that was killed.
  - **Killed at `docker stop`:** Caddy serves the new page, and the old backend still runs.
  - **Killed at `docker run`:** the old backend is gone, and the new one has not started.
- **Tried on the development machine:** `bash -n` on the two scripts. The deployment script ran with the stand-ins of the earlier records in thirteen cases, and the stand-in for `docker` killed the script as the test's does. This shows the script's own flow, and nothing about Docker or Caddy. The cases:
  - a deployment killed at `docker stop` and at `docker run`, each followed by an image that cannot start, and the second also by one that can;
  - a container of the killed deployment left on the host, where the rollback still went to the image from before;
  - a new host whose first deployment was killed, with and without a container left;
  - a deployment stopped between the two moves of the web folder;
  - a previous configuration that Caddy does not load again, and a Caddy that is not running, where nothing was changed;
  - a host without a web folder, a first deployment that fails, a configuration that does not load, and the order of the calls in a deployment that works.
- **Shown to fail,** as for finding 7 above. A throwaway branch, the PR's branch with this fix and one commit on top, had a CI job for each thing to break. Its draft PR was [#140](https://github.com/phanmi/tyler_agent/pull/140), which is closed, and the branch is deleted. The job that broke nothing was the first run of the fix with Docker and Caddy. Each job's log was read:

| What was broken | The check that failed, as the scripts printed it |
|---|---|
| Nothing | None: both scripts passed. The log has the two kills. After each, the next deployment printed "The last deployment was cut off, so the web folder from before it was put back." and rolled back to the image from before. |
| As before the fix: the page of the deployment that was cut off stays, and the previous web folder is thrown away | At the kill at `docker stop`: `expected` the image from before `to be running, found` the image of the deployment that was killed |
| As before the fix: a rollback goes to the image of the container on the host | At the kill at `docker run`: `the new image did not become healthy and there is no previous image`. The kill at `docker stop` passed, because the old container still runs there. |

- **Still not run:** anything on AWS, and part 1 of the PC check.

### 2026-12-06 PR C: a cut-off deployment is rolled back completely

The automated review looked at the head with D23's fix and had two findings. Both are about what that fix left open.

- **Finding 1: the check of Caddy runs before the recovery.** The review says that after a reboot between the two moves of the web folder, Caddy cannot start without the folder, so the script refuses the host before it puts the previous folder back.
  - **Checked against the code and Docker's source:** the effect holds, and the way to it is another one. The host's Caddy runs with `--restart unless-stopped`. Docker reports a container that it keeps starting again as running, so `require_running_proxy` passes.
  - **What did go wrong:** the recovery put the folder back and asked Caddy to reload while Caddy was between two starts. The deployment stopped and said that Caddy did not load the previous configuration, which was not the reason. The next deployment worked, because Docker starts Caddy within a minute once the folder is back.
  - **The agent made this worse with D23's fix.** Before it, the folder went back first, and Caddy had the time of the image pull to come up.
  - **The test did not cover it.** Its Caddy had no restart policy, and was never started again without a web folder.
- **Finding 2: the recovery restores only the page.** The review says that a deployment that fails at the pull, the copy or the token, after the recovery, leaves the old page with whatever backend the cut-off deployment left.
  - **Checked against the code:** it holds.
  - **Cut off with no backend:** the host ends with the old page and no backend.
  - **Cut off after the new backend started:** the host was on one version, the new one. The recovery put the old page back, so a pull that failed left it mixed. That is worse than the review says.
  - **A new configuration that does not load** has the same gap. The script says "the backend was not touched", which is true and not enough there.
- **The options:** A, roll the cut-off deployment back completely at the start: the page, Caddy and the backend. B, only the order: the folder before the check of Caddy, and the pull, the copy and the token before the recovery. C, won't fix in this PR. The agent proposed A.
- **Decided:** A for both, in the words "A, fix it, commit and push, reply to the comments" (D24).
- **What was done:**
  - **The page comes first.** `recover_cut_off_deployment` puts the previous web folder back and has Caddy load it.
  - **A Caddy that is not up is started again.** When Caddy does not take the configuration, `start_proxy_again` looks whether it is up. If not, it restarts the container, which skips Docker's wait, and then waits up to 30 seconds for Caddy to take the configuration. A Caddy that is up is not restarted: one that refuses the configuration would not come back.
  - **The backend goes back to the image that the web folder names.** If the host still runs that image, nothing happens. Otherwise the script stops what is there, starts that image and waits for it. A new host has no such image, and ends with no backend.
  - **The token is read before the recovery,** because the recovery may start a backend.
  - **What does not come back is printed, and the deployment goes on.** A host whose previous version does not come back is mended only by a new deployment, so stopping there would help nobody.
  - **The check of Caddy stays before the recovery.** A Caddy that Docker keeps starting again passes it, and a Caddy that was stopped is still refused with nothing changed.
  - **The host gets 20 minutes for the script, and no longer 15,** in `send-deploy-to-host.sh`. The recovery can start a backend and wait for it.
- **What stays as it is:** between a deployment that was cut off and the next one, the host is as it was left. Something that runs when the host starts could change that, and would be a design of its own. The agent offered a follow-up issue for it. The maintainer later decided that the rerun is the designed behaviour, and that no issue is opened (D27).
- **The deployment test:**
  - **Its Caddy has the host's restart policy,** `--restart unless-stopped`. The smoke test's Caddy has it too, because both start it with the same function.
  - **The check for a stop between the two moves now restarts Caddy,** as a reboot does. It waits until Docker has started Caddy eight times, so that the next start is 25 seconds away, as it is when a deployment comes minutes after a reboot.
  - **The deployment that is killed at `docker run` is followed by an image that cannot be pulled.** That deployment starts no backend, so only its recovery can have brought the old one back.
  - **`check_backend_runs` says so when there is no backend container.**
- **Tried on the development machine:** `bash -n` on the scripts in `deploy/`. The deployment script ran with the stand-ins in fourteen cases. This shows the script's own flow, and nothing about Docker or Caddy. The cases:
  - a reboot between the two moves, with a Caddy that is not up;
  - a deployment killed at `docker run`, followed by an image that cannot be pulled, with no backend left and with the killed deployment's backend left;
  - a deployment killed at `docker stop`, followed by an image that cannot be pulled, where no backend was started;
  - a new host whose first deployment was killed with its backend left;
  - an image from before that does not become healthy in the recovery, and a Caddy that is up and does not load the previous configuration, where the deployment went on in both;
  - a Caddy that is stopped, where nothing was changed;
  - the six cases of the earlier records that this change touches.
- **Shown to fail,** as before. The draft PR of the throwaway branch was [#141](https://github.com/phanmi/tyler_agent/pull/141), which is closed, and the branch is deleted. Each job's log was read:

| What was broken | The check that failed, as the scripts printed it |
|---|---|
| Nothing | None: both scripts passed. |
| A Caddy that is not up is not started again | At the reboot between the two moves: `Caddy answered HTTP 000 for the page`. Before it, the deployment said that Caddy loaded neither the new configuration nor the previous one. |
| The recovery puts only the page back | At the kill at `docker run`, after the pull failed: `expected` the image from before `to be running, found no backend container` |
| As before D23: the page of the deployment that was cut off stays | At the kill at `docker stop`: `expected` the image from before `to be running, found` the image of the deployment that was killed |

- **What the job that broke nothing showed,** which was the first run of this fix with Docker and Caddy:
  - **A Caddy that Docker keeps starting again passes the check of the host.** That was read in Docker's source before, and not run. The first reload then got `Container ... is restarting, wait until the container is running` from Docker.
  - **The recovery started Caddy again, and Caddy took the configuration.** The page was served after the deployment's rollback.
  - **After the kill at `docker run`, the recovery started the image from before.** The pull then failed with `not found`, and that image ran.
- **No longer shown:** the job of #140 that sent a rollback to the image of the container on the host. After a complete recovery that container is the image that the web folder names, so the two no longer differ in any state that the test reaches.
- **Still not run:** anything on AWS, and part 1 of the PC check.

### 2026-12-06 PR C: the sign of a cut-off deployment stays until the backend is back

The automated review looked at the head with D24's fix and had two findings. Its review of the throwaway PR for this round's fix then had a third, which is open.

- **Finding 1: the recovery removes its own sign too early.** The recovery put the page back first. That moves the previous web folder, which is the only sign that a deployment was cut off, before the backend is back.
  - **Checked against the code:** it holds, and it takes three failures in a row.
    1. A deployment is cut off.
    2. The next one is cut off in its recovery, after the page step and before the backend step has ended.
    3. The one after that fails before it replaces the backend, for example at the pull.
  - **The host then has** the old page with no backend, or with the backend of the first deployment that was cut off.
- **Finding 2: the record of D24 leaves finding 1 out.** It holds.
  - **How it happened:** the review posted finding 1 on the throwaway PR #141, ten seconds before the agent closed that PR. The agent read #138's comments again before it pushed the record, and not #141's.
  - **From this round on,** the agent waits for the review of a throwaway PR and reads it before it closes the PR and before it pushes.
- **The options for finding 1:** A, the recovery brings the backend back first and the page last, so the previous web folder stays until the backend step has ended. B, won't fix, and the guide says that a recovery that is cut off is not done again. The agent proposed A.
- **Decided:** A, in the words "A, fix it, commit and push, reply to the comments" (D25). Finding 2 is fixed by this entry.
- **What was done:**
  - **`recover_cut_off_deployment` restores the backend first.** It takes the image's name from the previous web folder where it lies, and no longer from the web folder after the move.
  - **The backend step is a function of its own,** `restore_previous_backend`.
  - **The page comes last,** with the restart of a Caddy that is not up, as in D24.
- **What this costs:** after a reboot without a web folder, the page comes back after the backend and no longer before it. That is up to three minutes later when the image from before does not become healthy.
- **The deployment test:** one check replaces the check that killed a deployment at `docker run` once.
  - **It kills a deployment at `docker run`,** when the old backend is gone.
  - **It kills the next one at the same command.** There the recovery starts the old image again.
  - **The third cannot be pulled.** It starts no backend itself, so only its recovery can have brought the old one back.
- **Tried on the development machine:** `bash -n` on the two scripts. The deployment script ran with the stand-ins in ten cases: the new one, and nine of the earlier records that the new order touches. This shows the script's own flow, and nothing about Docker or Caddy.
- **Shown to fail,** as before. The draft PR of the throwaway branch was [#142](https://github.com/phanmi/tyler_agent/pull/142), which is closed, and the branch is deleted. Each job's log was read:

| What was broken | The check that failed, as the scripts printed it |
|---|---|
| Nothing | None: both scripts passed. The third deployment printed that the last one was cut off, and restored the image from before. |
| As before the fix: the page goes back first, and the backend after it | At the recovery that was cut off: `expected` the image from before `to be running, found no backend container`. The third deployment did not print that the last one was cut off. |
| The recovery puts only the page back | At the same check, with the same words. |

- **Finding 3, open: a container that already runs is not asked whether it answers.** The review of #142 raised it on this round's fix. The maintainer has not decided it, and nothing was changed for it.
  - **What the review says:** the recovery leaves the backend alone when Docker reports a running container of the image from before. If a recovery was cut off after it started that container and before the container answered, the next recovery skips the wait, and moves the previous web folder.
  - **Checked against the code:** it holds, and it takes four things together.
    1. A deployment is cut off after the old backend is gone.
    2. The next one is cut off between the start of the old image and the end of the wait for it.
    3. That container does not come to answer. It is the image that the last complete deployment ended with, so this needs a reason of its own, such as data that the newer image changed.
    4. The one after that fails before it replaces the backend.
  - **What the wait would change:** what the deployment prints. D24 has the deployment go on when the image from before does not become healthy, so the page goes back in both cases, and the host ends the same.
  - **The same holds for a backend that Docker keeps starting again.** Docker reports it as running, as it does for Caddy.
  - **The options:** A, the recovery waits for a container that already runs, as it does for one it started, and starts the image again when it does not answer. The test gets a cut-off after the container has started. B, won't fix, with the four conditions as the reason. The agent proposes A, because it is one more request for a healthy backend, and the output is then true in every case.
- **#123's criterion** is "A deploy ships the frontend and the backend together, and a rollback restores both." The review counts it as not met. As the agent reads the state after this round:
  - **A deployment that runs to its end** ships both, and its rollback restores both.
  - **A deployment that follows one that was cut off** first restores both, also when the one before it was cut off in that recovery.
  - **Open at that time:** finding 3, which D26 closed.
  - **The time between a cut-off and the next deployment** is mended by the next deployment. D27 later made that the designed behaviour, and no issue is opened for it.
  - **The tick of the criterion in #123 is the maintainer's.**
- **Still not run:** anything on AWS, and part 1 of the PC check.

### 2026-12-06 PR C: the recovery waits for a backend that already runs

The automated review of the head with D25's fix raised finding 3 of the entry before this one on #138 too. Its review of the throwaway PR for this round's fix then had a finding on the new check, which is open.

- **Decided:** A for finding 3, in the words "A, fix it, commit and push, reply to the comments" (D26).
- **What was done:**
  - **`restore_previous_backend` waits for a container of the image from before that runs.** It is the wait that a started image gets, of up to three minutes.
  - **A backend that does not answer in that time is replaced.** So is one that Docker has started again. The script stops it and starts the image again, as it does when the host runs another image or none.
  - **A backend that ran all along answers the first request,** so for it this is one request more.
- **What this costs:** the longest recovery takes three and a half minutes more, for the wait and the stop of a backend that never answers. The waits and stops of the longest deployment then add up to about 14 minutes. The 20 minutes that the host gets for the script are kept.
- **The deployment test:**
  - **A deployment can be killed after a Docker command has ended,** and no longer only before the command runs. `cut_off_deployment` takes `before` or `after`.
  - **The check for a recovery that was cut off runs both ways.** The kill before `docker run` leaves no backend, as in D25. The kill after it leaves the old image starting.
  - **The third deployment cannot be pulled, and the check asks the backend once when it has ended.** So after the kill that follows `docker run`, the backend answers only if that deployment waited for it.
- **Not tested:** a backend that runs and never answers, and one that Docker keeps starting again. The first would add three minutes of waiting to the test. Both end in the steps that a missing backend takes, and the check with the kill before `docker run` covers those.
- **Tried on the development machine:** `bash -n` on the two scripts. The deployment script ran with the stand-ins in five cases: a backend that was left starting, one that never answers, one that Docker keeps starting again, and two of the earlier records. The other earlier cases were not run again, and the test's own stand-in for docker was not tried there. The maintainer said "skip the local check, go straight to the CI run".
- **Shown to fail,** as before. The draft PR of the throwaway branch was [#143](https://github.com/phanmi/tyler_agent/pull/143), which is closed, and the branch is deleted. Each job's log was read:

| What was broken | The check that failed, as the scripts printed it |
|---|---|
| Nothing | None: both scripts passed. |
| As before the fix: a running container of the image from before is taken as restored | At the recovery that was cut off after `docker run`: `the backend answered HTTP 000` |
| As before D25: the page goes back first, and the backend after it | At the recovery that was cut off before `docker run`: `expected` the image from before `to be running, found no backend container` |

- **What the job that broke nothing showed** for the kill after `docker run`: the second deployment printed `Restoring` with the image from before, and was killed. The third printed that the last one was cut off, and no `Restoring`. So it waited for the container that ran. It failed at the pull, and the backend answered when it ended.
- **Finding 4, open: the new check depends on how long the backend takes to start.** The review of #143 raised it. The maintainer has not decided it, and nothing was changed for it.
  - **What the review says:** without the fix, the check fails only if the backend does not answer yet when the third deployment has ended. A backend that starts fast, or a pull that fails slowly, lets the check pass without the fix.
  - **Checked against the test:** it holds for the check without the fix. With the fix the check passes whatever the times are.
  - **How far apart the two times are** was not measured. The step's output in CI carries one timestamp for all its lines. As the agent reads the steps, the third deployment ends about a second after the kill, and the backend starts a Java process and the Python worker before it answers. In #143 the check failed without the fix, as it should.
  - **The options:** A, the test holds the backend back. It pauses the container that the killed recovery started, and the stand-in for docker lets it go on when a deployment asks for its restart count, which only the wait does. Without the fix the backend stays paused, and the check fails every time. B, won't fix, because the check is certain with the fix, and without it the times are far apart. The agent proposes A.
- **#123's criterion,** as the agent reads the state after this round:
  - **A deployment that runs to its end** ships both, and its rollback restores both.
  - **A deployment that follows one that was cut off** first restores both, and waits until the backend answers. That holds too when the one before it was cut off in that recovery.
  - **The time between a cut-off and the next deployment** is mended by the next deployment. D27 later made that the designed behaviour, and no issue is opened for it.
  - **The tick of the criterion in #123 is the maintainer's.**
- **Still not run:** anything on AWS, and part 1 of the PC check.

### 2026-12-06 PR C: the test holds the backend back

The automated review of the head with D26's fix raised finding 4 of the entry before this one on #138 too, and named the pause as a way to do it.

- **Decided:** A for finding 4, in the words "A, fix it, commit and push, reply to the comments". It changes the test only, so the plan gets no decision row for it.
- **What was done,** in `deploy/test-deploy-on-host.sh`:
  - **The test pauses the backend that the killed recovery started,** right after the kill. A paused container runs for Docker, and does not answer.
  - **The stand-in for docker lets it go on when a deployment asks for the backend's restart count.** In the deployment script only the wait for a backend asks for it.
  - **Without the wait nothing lets the backend go on.** The check then fails whatever the times are.
  - **The check has a function of its own,** `check_waits_for_backend_left_starting`. The check for a recovery that was killed before `docker run` is as it was in D25.
- **What stays:** the moment between Docker's start of the container and the pause. The backend starts a Java process and the Python worker before it answers, and the pause is the test's next command after the kill.
- **Tried on the development machine:** `bash -n` on the test script, and nothing else, as the maintainer said for the round before.
- **Shown to fail,** as before. The draft PR of the throwaway branch was [#144](https://github.com/phanmi/tyler_agent/pull/144), which is closed, and the branch is deleted. Each job's log was read:

| What was broken | The check that failed, as the scripts printed it |
|---|---|
| Nothing | None: both scripts passed. The third deployment's wait let the paused backend go on, and it answered when that deployment ended. |
| A running container of the image from before is taken as restored | At the recovery that left its backend starting: `the backend answered HTTP 000` |
| As before D25: the page goes back first, and the backend after it | At the recovery that was cut off before `docker run`: `expected` the image from before `to be running, found no backend container` |

- **The review of #144 found no issues.** It was read before #144 was closed.
- **#123's criterion** is as in the entry before this one. The tick in #123 is the maintainer's.
- **Still not run:** anything on AWS, and part 1 of the PC check.

### 2026-12-06 PR C: a deployment that was cut off is finished by the next one

- **The question:** in the entries before this one, the agent had offered a follow-up issue for something on the host that mends a deployment that was cut off, without waiting for the next deployment. The maintainer asked what the issue would be, and said: "my expectation is that no new issue should be raised from this PR".
- **The options:**
  - **A, close it in PR C.** A unit that the host's first boot installs runs the recovery when the host starts. The recovery script would have to stay on the host, where today it comes with each deployment. It could be verified only on AWS. It would cover a reboot, and not a script that was killed. It adds a structure, so it needs a design of its own.
  - **B, the rerun is the designed behaviour,** and nothing is left to follow up.
  - **The agent proposed B.** This is one host, and a deployment is started by hand. The workflow that fails is the sign, and the next deployment is the repair.
- **Decided:** B (D27).
- **What was changed:** this record only. The entries of this day that called the time in between a gap, or the follow-up issue only offered, now point to D27. The scripts are as they were. So is the deployment guide, which already says to run the deployment again and what the host does until then.
- **No issue comes out of PR C.**
- **The review of the head with the held backend found no issues,** and CI passed on that head.
- **#123's criterion:** as the agent reads D27, PR C leaves nothing of "A deploy ships the frontend and the backend together, and a rollback restores both" to a later PR. The tick in #123 is the maintainer's.
- **Still not run:** anything on AWS, and part 1 of the PC check.

### 2026-12-06 PR D: step 19, the design

PR C is merged (#138). The automated review of its last commit found nothing, and CI passed on it. The [design for PR D](#pr-d) is written and waits for the maintainer's approval. No code is written.

- **What was read for it:** the three issues, the chat's way through the backend (`AgentController`, `PythonAgentService`, `ConversationLane`, `PythonWorker`, `ProtocolSession`, `ProtocolFailures`, the exception handlers), the page's side (`api.ts`, `App.tsx`, `useCutOffRecovery`, `cutOffOutcome.ts`, `MessageInput`), the session guide, and of the two standards the rules that the issues name and the sections on services, exceptions, the worker and tests. The standards are read in full before the code is written.
- **What the design proposes, in short:** the page sends a random ID with each message. The backend keeps an entry for each ID and runs an ID once, and a repeat gets what the first request got. A new request, `GET /api/agent/chat/{messageId}`, tells the page what became of one message, and waits while that message runs. After a cut-off chat, and when the user comes back to a request that still waits, the page asks with it and no longer reads the conversation for the answer.
- **It has four questions,** which are under [Q5 to Q8](#q5-to-q8-decided-as-d29-to-d32) since they were decided: where the entries are kept (Q5), what `saved` is taken from (Q6), who has the given-back text (Q7), and a chat request that arrives after the backend said "unknown" (Q8). Each has a proposal.
- **Where the design leaves the plan's draft:**
  - The plan's question lists "still running" among the backend's answers. In the design the request waits for the run's end, so the page never gets that answer.
  - The plan lists "not known" as one answer. The design splits it in two on the page, by whether the message was sent inside the backend's memory.
- **The agent's reading, and not checked by a run:**
  - That every error of the backend carries the JSON error text was read in the handlers and in the token filter. What Caddy sends with its own 502 and 504 was not looked at. Step 24 has Caddy running and can show it.
  - That cancelling a request keeps Chrome from sending it again by itself is taken from how `fetch` is specified, and was not tried. Step 24 can show that too.
  - The number 100 of answer 3 is the agent's, and the maintainer's to set.
- **Found on the way, and not part of the three issues:** a chat that was not cut off and whose run failed after it saved something gets the usual text of its failure. Only `MODEL_ANSWER_UNUSABLE` has a text that warns. A run that passes its time limit, for example, ends as a `ProtocolException`, for which no handler is written, so the page shows "Internal server error. Please try again later", also when a meal was saved. This was read in the code and not tried. With Q6 decided as A the backend knows what such a run saved, and the text could warn. The design does not do that, because none of the three issues asks for it.

### 2026-12-07 PR D: the four questions are decided

- **The questions:** the design was put to the maintainer with its four questions. Each had two options, and the agent proposed A for each. The maintainer was asked them as Q1 to Q4. The plan had a Q1 to Q4 already, so they are [Q5 to Q8](#q5-to-q8-decided-as-d29-to-d32) in this record.
- **Decided:** A for each (D29 to D32), in the words "A for all four, commit and push the design".
- **The agent's reading of these words (D28):** they decide the four questions and have the design committed. The questions were all that the design left open, so the agent takes the words for the design's approval too. They do not name step 20, so no code is written until the maintainer says so.
- **What the maintainer was told with the questions, and did not change:**
  - the number 100 of answer 3, which the agent named as its own;
  - that the backend refuses a chat request without an ID;
  - that the page's question waits while the message runs.
- **Found on the way:** the failure texts that do not warn after a save, of the entry before this one, were put to the maintainer with the questions, to be taken into PR D on the maintainer's word. The answer names the four questions only. So PR D leaves those texts as they are, and the agent opened no issue for them.
- **What was changed:** this record only. The questions moved from the end of the design to the decisions, with the chosen option marked, and the design names the decisions where it named the questions.
- **Still not checked by a run:** what Caddy sends with its own 502 and 504, and that Chrome does not send a cancelled request again. Step 24 can show both.

Step 20 is next. It waits for the maintainer's word.

### 2026-12-07 PR D: step 20, the backend runs a message once

The maintainer started the step with the words "start step 20". The backend now takes an ID with each chat request, runs an ID once, and tells what became of one message.

- **Read first:** the backend standards in full, and the frontend standards before the one changed line in the packaged app's smoke test.
- **What was built,** as the [design](#pr-d) names it:
  - **`ChatRequestValidator`** refuses a chat request without an ID of 32 lowercase hexadecimal characters and names the field. It also holds the blank-message check that the controller had.
  - **`ChatMessageRuns`,** behind `IChatMessageRuns`, keeps the entries, and its comment says how an entry changes. `ChatMessageOutcome` is the form in which it tells what became of a message: answered, failed, or unknown.
  - **`PythonAgentService.ask`** takes the ID and runs the message through `ChatMessageRuns`, which is asked before the lane. When a run fails, the lane's thread asks the worker whether the run may have saved something, and notes that on the entry before the lane takes the next message.
  - **`PythonWorker.latestRunMayHaveSaved`** is the one new method of D30. It reads the session's ledger through the new `ProtocolSession.mayHaveSaved`, and it says no for a call that started no run.
  - **`AgentController`** answers `GET /api/agent/chat/{messageId}`.
  - **Unchanged:** the worker protocol, `contracts/agent/` and Python.
- **What the design left open, and the agent chose:**
  - **The ID of the question is not checked for its form.** The chat request refuses an ID of another form, so such an ID can have no entry, and the answer is "unknown". A 400 would be no answer to the page, which would then ask again each time the user comes back.
  - **A repeat or a question whose thread is interrupted while it waits** gives up with `REQUEST_CANCELLED`, as a request does that waits for the lane. A thread is interrupted when the server stops.
  - **A run that ends with an `Error`,** such as memory that ran out, ends its entry as failed. Without that, every repeat and every question about the message would wait for ever.
  - **"The same words under two IDs: two runs"** got no test of its own. `equalFoodEntriesAppendHaveStableIdsAndSupportCalendarDeletion` sends one message twice and expects two food records, and since this step each of the two requests has its own ID.
- **Found on the way:**
  - **A write that Java refused counts as "may be saved".** The ledger marks every write operation that failed as one whose end is not known, also when a validator refused it before anything was written. `WorkerMessages` gives the reason: a thrown exception does not prove a rollback. So the question says `"saved": true` for a `recordFood` with a negative amount, where nothing was saved. The ledger did this before PR D, and D30 takes `saved` from it. With step 22 the page will then tell the user to check the Calendar where there is nothing to find. This was put to the maintainer with the report of the step, and is [decided as D33](#2026-12-07-pr-d-a-refused-write-still-counts-as-maybe-saved).
  - **Two more senders of the chat request,** which the design did not name. One is `src/main/resources/static/index.html`, a page that no document mentions. The other is the packaged app's smoke test, `desktop-smoke.cjs`, which without an ID would wait for a write that never comes. Both send an ID now.
  - **Two tests would have passed for the wrong reason.** `BackendReadinessIntegrationTest` and `httpChatHistoryAndClearContractsRemainCompatible` expect 400 for a provider without a key. A request without an ID gets 400 too. Both send an ID now and check the text of the error.
  - **The page sends no ID before step 21.** On this step alone the app's chat gets 400. The UI tests answer in the backend's place, so they do not show it.
- **How it was checked:**
  - **`mvn clean test`:** 998 tests, no failure, 5 skipped. The skipped ones are in four classes that this step does not touch.
  - **Each new check was shown to fail without its code.** 23 changes were made to the code, one at a time, and taken back. Each made the tests fail that are written for it:
    - in `ChatMessageRuns`: every request runs, every ID finds the first entry, the question does not wait, nothing is dropped, an entry that runs is dropped too, the start of the memory is not moved, "unknown" carries no time, an `Error` does not end the entry, a noted save is left out, an interrupted wait fails in another way;
    - in the validator, the controller and the configuration: the ID is not checked, the blank message is not checked, the missing request is not checked, the ID is not passed to the service, the empty fields of an answer are sent, `ChatMessageRuns` is no bean;
    - in the ledger's read: `ProtocolSession` does not count a write whose end is not known, the worker does not empty its ledger at a call, the worker never reads it;
    - over HTTP with the real worker: every request runs (the two new tests of a repeat fail, and two older ones), the service notes no save (ten tests fail), the question does not wait (its new test fails), the worker does not empty its ledger (the request that was refused after a time limit says "saved").
  - **`npm run check`,** for the line in the smoke test: 146 UI tests and the script tests passed, and the build ran.
  - **The Python checks,** though nothing of Python changed: 1,009 tests passed and 1 was skipped, with the format, lint and type checks clean.
  - **The links** of the documents.
- **Not checked:**
  - The packaged app's smoke test was not run on this machine. CI's "Windows packaged smoke" job runs it.
  - The PC check. It is made on the PR's last commit.
- **Documents:** the developer guide's table of endpoints, and the session guide's rows for `PythonAgentService`, `ChatMessageRuns` and `PythonWorker`. The developer guide's paragraph on a cut-off chat and the [user guide](../guides/PHONE.md) stay as they are until the page sends the ID and asks the server (steps 21 and 22).

### 2026-12-07 PR D: a refused write still counts as maybe saved

- **The finding** is the first one that [step 20](#2026-12-07-pr-d-step-20-the-backend-runs-a-message-once) found on the way: the question says `"saved": true` for a message whose write a validator refused.
- **The options:**
  - **A. Leave it.** The answer is wrong to the safe side only: it warns where nothing was saved, and never says "nothing saved" where something was. The agent proposed this.
  - **B. Count a validator's refusal as "nothing saved".** That changes the `writeOutcome` that the bridge sends to Python with a failed operation, so it changes the worker's contract and its fixtures on both sides, and would need a design of its own.
- **Decided:** A (D33), in the words "A, commit and push step 20, then start step 21".
- **What follows:** no code changes. Step 20 is committed and pushed on these words, and step 21 starts.

### 2026-12-07 PR D: step 21, the page sends the ID and settles a request that still waits

The page now sends an ID with each message, and it cancels a chat request that still waits when the user comes back to the page.

- **What was built:**
  - **`sendMessage`** takes the message's ID and a signal that cancels the request. A request that its caller cancelled ends as a cut-off chat, as one that signing out cancelled does.
  - **`useMessageUnderWay`,** the new hook in `components/chat/`, makes the ID with `crypto.getRandomValues`, a new one for each press of Send. It holds the message that was sent last and the handle that cancels its request, and it cancels that request when the page is shown again. Its comment says how its state changes.
  - **`App`** sends through the hook and no longer keeps the text of the cut-off message itself.
- **Where the step ends, as the agent reads the plan:** after the cancelling, the page finds out from the server as it did after every cut-off chat before: it reads the conversation again and guesses from its end. The question about the one message, `GET /api/agent/chat/{messageId}`, takes the guess's place in step 22, for both cases at once, because the design has them go one way. So `api.ts` has no function for the question yet, and the hook does not hold yet when the message was sent. Step 22 is the first to use either.
- **What the user sees between this step and step 22:** a user who leaves the page during a run and comes back before the answer has the request cancelled, though its answer would have come. The screen then shows the server's conversation, with the answer in it, under the line "The connection was lost while Tyler was answering". No connection was lost in that case. With step 22 the reply is shown as usual. The desktop app's window may do the same when it is minimized and brought back during a run. That was not tried.
- **Found on the way:** in the UI tests' environment, the reason that an `AbortController` makes by itself is not an instance of the page's `DOMException`. A throwaway test showed it. `sendMessage` knows a cancelled request by that class. So the API test for a request that its caller cancels names the reason itself, and no test here runs a browser's own reason through `sendMessage`. The App tests put a stand-in in `sendMessage`'s place.
- **How it was checked:**
  - **`npm run check`:** 152 UI tests in 13 files and the script tests passed, with the format, lint and type checks clean, and the build ran.
  - **Each new test was shown to fail without its code.** Seven changes were made to the code, one at a time, and taken back: the request carries no ID, the signal is not passed on, the request is not cancelled when the page is shown again, the request is cancelled when the page goes away, every message gets one ID, the ID is too short, the hook keeps the first message.
  - **The links** of the documents.
  - **The Java and Python checks** were not run again. Nothing of theirs changed since their run for step 20.
- **Not checked:**
  - The page against the real backend. The UI tests answer in the backend's place, and they hold the ID to the validator's form, 32 lowercase hexadecimal characters. The PC check runs the real pair.
  - A real browser: that it reports the page as shown again when the user comes back, and that its own reason for a cancelled request is taken for a cut-off chat. Step 24 and the PC check can show both.
- **Documents:** the developer guide says that each message has its own ID and who cancels a chat request, and it no longer lists the two cases of #132 as not covered. The [user guide](../guides/PHONE.md) has nothing on a screen that stays at "Thinking...", so it did not change.

Step 22 is next.

### 2026-12-07 PR D: it resolves every open issue from 130 to 137

- **The requirement** is the maintainer's, in the words "I want to make a requirement where all issues from 130 to 137 needs to be resolved by this pr". It is D34.
- **What the numbers are:** six open issues, #130, #132, #133, #134, #136 and #137. The numbers 131 and 135 are PRs of this work, and both are merged.
- **What PR D had before:** #132, #133 and #134 (D17).
- **What is new in it:**
  - **#130,** signing out on the server. D15 put it before the server is switched on, and named no PR for it. The issue asks for a design first, which says what becomes of D4. It is the largest of the three: it changes what the cookie holds and what the filter checks, and the server keeps something over a restart.
  - **#136,** the two faults of the food calendar. It was to get a small PR of its own, by [the decision of 2026-12-02](#2026-12-02-step-14-a-second-review-and-the-findings-are-decided). D34 takes that PR's place.
  - **#137,** the development launcher that keeps running. It had low priority, and no PR was named for it.
- **What changed in the plan:** steps 25 to 28, one more design to approve (step 25), the row of the sign-out criterion in [the table of #123's criteria](#how-the-steps-cover-123), and [the split](#the-split).
- **The agent's reading, and not the maintainer's words:**
  - **"Resolved"** is read as: the PR meets the acceptance criteria of each of the six issues, and its description names each with a closing word, so that merging the PR closes them.
  - **The order of steps 25 to 28.** Only step 26 waits for another one: step 25 and its approval. Step 27 changes `handleSend` in `App`, which steps 22 and 23 change too, so it comes after them.
  - **The acceptance criteria of #136 and #137** are the agent's draft in the issues. They are taken as they stand until the maintainer changes them.
- **To keep in view for step 25:** steps 21 and 22 count a chat request that signing out cancelled as a cut-off chat. #130 leaves it to its design whether the page keeps cancelling its requests when it signs out.
- **Not done:** no issue was changed. The text of #136 still speaks of a small PR of its own.
- **The name of the PR,** "One chat message, one run", no longer says all that the PR holds. Its title is chosen when the PR is opened.

Step 22 is still next.

### 2026-12-07 PR D: step 22, the page asks what became of a cut-off message

The maintainer started the step with the words "commit and push step 21, then start step 22". Step 21 and D34 were committed and pushed on these words, as two commits. After a cut-off chat the page now asks the backend what became of that one message, and no longer guesses from the text of the conversation.

- **What was built:**
  - **`loadMessageOutcome`** in `api.ts` sends `GET /api/agent/chat/{messageId}` and checks the form of the answer. Anything but one of the backend's three answers fails.
  - **`sendMessage`** takes an error without the backend's own text for a cut-off chat. Every error of the backend has the form `{ "error": "..." }`, also the token filter's 401. A proxy's 502 or 504 does not.
  - **`cutOffOutcome.ts`** has the table of answer 5 as one function, `settleCutOff`. It goes from the backend's answer, and from how long ago the message was sent, to four things: what is shown, whether the message is given back, and whether the records and the conversation are read again. `endsWithAnswerTo` is gone.
  - **`useMessageUnderWay`** also holds when the message was sent.
  - **`App`** asks, and does what the table says. It reads the conversation again in the fifth row only.
  - **`useCutOffRecovery`** is as it was, but for its comment.
- **What the design left open, and the agent chose:**
  - **The words of the lines.** The design says what each line tells the user. The [user guide](../guides/PHONE.md#when-the-connection-is-lost-during-a-chat) lists them as they are.
  - **The two lines of the recovery itself are new too.** The old ones spoke of a lost connection and of loading the conversation. Now the page may have cancelled the request itself, and it asks a question. They read "Checking with the server what became of your message..." and "Tyler could not find out what became of your message."
  - **A message that is given back also stays in the conversation on the screen,** in the third and the fourth row. The design says that it stays in the second row, and says nothing for these two. In the fifth row the server's conversation takes the place of the one on the screen, as it did after every cut-off chat before.
  - **The edge of the backend's memory.** A message that was sent exactly as long ago as the backend remembers counts as sent before that time, so the page says that the server cannot tell.
  - **The page's wall clock says how long ago the message was sent.** A clock that stands still while the phone sleeps would make an old message look new. The time that the backend's answer travels makes the message look a little older, which errs towards "cannot tell".
  - **An answer with status 200 that is no JSON** stays the error that it was. The agent knows of no proxy that answers a chat request so.
- **What the user sees now** when coming back during a run that is doing well: the request is cancelled, the line "Checking with the server what became of your message..." stands until the run has ended, and then the reply is shown as usual. The desktop app's window may do the same when it is minimized and brought back during a run. That was not tried.
- **Found on the way:**
  - **A question that never ends** has nothing that ends it. It was put to the maintainer as [Q9](#q9-decided-as-d35) with the report of the step.
  - **The line of the second row names the Calendar only,** as the design does, and as the backend's own error does. `saved` is also true for a workout plan and for a file. The user guide names the place to look for each of the three.
  - **A test of signing out** had the page read the conversation again after a sign-out that failed (`SessionGate.test.tsx`). It now has the backend answer the question.
- **How it was checked:**
  - **`npm run check`:** 168 UI tests in 14 files and the script tests passed, with the format, lint and type checks clean, and the build ran.
  - **The page's tests of answer 8 of the design,** but for the one of #134, which is step 23:
    - a chat request that never ends, with the page taken away and brought back, and a chat that is answered while the page is away (`ChatCutOff.test.tsx`);
    - each row of the table. The fourth row is the test of the same words twice, of which the second never arrived. The fifth row runs with a conversation that ends with the same words and an answer, and with an empty one, as the backend gives when it cannot read the saved one;
    - a 502 without a body as the answer to the chat request, with the page's own HTTP layer and a stand-in for `fetch` (`ChatProxyAnswer.test.tsx`), and a 504 with an HTML page (`api.test.ts`);
    - a question that gets no answer, and in the fifth row a conversation whose read fails: nothing is given back, and the question is asked again.
  - **Each new test was shown to fail without its code.** 26 changes were made to the code, one at a time, and taken back:
    - in `api.ts`: a proxy's error is a refusal, the question goes out without the ID, the status of its answer is not checked, each of the three answers is taken without its field, a body of another form is taken;
    - in the table: each row with one of its four parts changed where a test names that part, the flag `saved` not read, the edge of the memory counted as inside it, and no message counted as inside it;
    - in `App` and the hook: the question asks about another ID, the message counts as sent just now, the time of sending is taken for the time since, a conversation that cannot be read counts as empty, the conversation is read in every row, the server's conversation is not shown, nothing is shown, the hook keeps no time.
  - **One of the 26 showed a weak test.** With "the server's conversation is not shown", one of the two cases of the fifth row still passed. The test got one more check, and the change was made again: both cases fail now.
  - **The links** of the documents.
  - **The Java and Python checks** were not run again. Nothing of theirs changed since their run for step 20.
- **Not checked:**
  - The page against the real backend. The UI tests answer in the backend's place, in the forms that `AgentControllerTest` holds the backend to. The PC check runs the real pair.
  - A real browser or phone. Step 24 and the PC check can show it.
  - What Caddy answers in fact when the backend behind it is down. The tests use an error without a body, and one with an HTML page. Step 24 can look at it.
- **Documents:** the developer guide has the three ways a chat is cut off and the table, and no longer the guess. The user guide's section on a lost connection has the new lines, and lost what it said about the guess and about #133.

Step 23 is next.

### 2026-12-07 PR D: a question that still waits is asked anew

- **The finding** is the first one that [step 22](#2026-12-07-pr-d-step-22-the-page-asks-what-became-of-a-cut-off-message) found on the way: nothing ends a question about a message that a phone leaves waiting for ever.
- **Decided:** A (D35), in the words "A, commit and push step 22, then start step 23". [Q9](#q9-decided-as-d35) has both options.
- **How the agent read the words:** step 22 was committed and pushed as it stood, with Q9 still waiting. The change for A came after it, as a commit of its own. The agent takes the words for the commit and the push of that change too, because A is that change.
- **What was built:**
  - **`useCutOffRecovery`:** a reload that is under way becomes due again when the page is shown again. Each reload gets a signal, which is aborted once its outcome is no longer used. The hook's comment has the new change of phase.
  - **`loadMessageOutcome`** takes that signal, so a question that waits is cancelled.
  - **`App`** uses nothing that arrives after the signal was aborted.
  - **Going away from the page cancels nothing.** The answer may still come while the page is away.
- **What the agent chose:** the read of the conversation, in the fifth row of the table, gets no signal. A read that was abandoned changes nothing on the screen when it ends, and the new question reads the conversation anew.
- **How it was checked:**
  - **`npm run check`:** 170 UI tests in 14 files and the script tests passed, with the format, lint and type checks clean, and the build ran.
  - **Two new tests.** With the page's own HTTP layer, a question that is never answered is cancelled when the page is shown again, and a second one is asked and answered (`ChatProxyAnswer.test.tsx`). A conversation that arrives late for the first question is not used (`ChatCutOff.test.tsx`).
  - **Each was shown to fail without its code.** Six changes were made, one at a time, and taken back: the waiting question is not asked anew, it is asked anew when the page goes away, the reload is not told that it was abandoned, the question goes out without its caller's signal, `App` does not hand the signal on, the late conversation is used.
  - **`pageBecomes`,** the tests' way of saying that the page went away or came back, moved into `tests/helpers/pageVisibility.ts`, for the two test files that use it.
  - **The links** of the documents.
- **Not checked:** a real phone. Whether a phone leaves a request waiting at all is still [not known](#not-known-yet).
- **Documents:** the developer guide's paragraph on what became of the message.

### 2026-12-07 PR D: step 23, a given-back message shows once

The maintainer started the step with the same words, "A, commit and push step 22, then start step 23". A message that was given back no longer comes back into the message field after a visit to another screen (#134).

- **What was built,** as D31 and answer 6 of the design have it:
  - **`MessageInput`** tells `App` once it has started with the text that it was given. It does so in an effect after the mount, because it changes `App`'s state.
  - **`App`** then forgets the text. The composer's key stays as it is, so the composer that has the text is not mounted anew.
- **What the agent chose:** `App` forgets the text when a composer has it, and not when it gives the text back. The answer about a message can come while Workouts or Settings is open, and no composer is there then. The text waits in `App` for the composer that the way back to Chat mounts.
- **How it was checked:**
  - **`npm run check`:** 175 UI tests in 14 files and the script tests passed, with the format, lint and type checks clean, and the build ran.
  - **The test of #134,** in `ChatCutOff.test.tsx`: a message is given back, and the user sends it and gets an answer, or changes it, or deletes it, or leaves it as it is. After a visit to Settings the message field is empty in all four cases.
  - **One more test:** a message that is given back while Settings is open is in the message field when Chat is open again.
  - **Each was shown to fail without its code.** Three changes were made, one at a time, and taken back. With an `App` that never forgets, and with a composer that never says that it has the text, the four cases fail. That is the code as it was before this step. With an `App` that forgets by itself, before a composer has the text, the one other test fails.
  - **A fault in the tests' own setup came out on the way.** A test that left an answer of its stand-in chat request unused passed that answer on to the next test. The stand-in is now emptied after each test.
  - **The links** of the documents.
- **Not checked:** a real browser or phone.
- **Documents:** the developer guide says who has a given-back message, and no longer lists #134 as not covered.

Step 24 is next.

### 2026-12-07 PR D: step 24, Chrome through Caddy

The maintainer started the step with the words "commit and push step 23, then start step 24". Step 23 was committed and pushed first.

- **The question** of #132: does Chrome send a chat request again by itself when its connection breaks, with Caddy between it and the backend? Step 13 saw it without Caddy.
- **Yes, when Chrome's connection to Caddy breaks while the chat waits for its answer.** In each of these cases the backend got the chat request twice, under the same ID:

  | What became of Chrome's connection to Caddy | They spoke | When the second request arrived |
  |---|---|---|
  | It was reset | HTTP/2 | 2 to 3 ms after Caddy dropped the first |
  | It was closed | HTTP/2 | the same |
  | It was reset | HTTP/1.1 | the same |
  | It was closed | HTTP/1.1 | the same |
  | It went dead without a word, and the user opened the calendar 12 seconds later | HTTP/2 | 10 seconds after the calendar was opened |

  - **The page cannot see it.** Chrome told the page of one request and one answer, and the page showed the reply as usual.
  - **The second request came on a new connection of Chrome's.** Caddy logged no error.
  - **A dead connection is found by the next request.** Nothing happened for the 12 seconds in which the chat alone waited on it. Ten seconds after the calendar asked for its day, Chrome gave the connection up and sent the chat request again on a new one.
- **No, in every other case that was tried.** The backend got the chat request once, or never:

  | Case | What Chrome got for the chat request | What the page did |
  |---|---|---|
  | The backend took the message, finished its run, and broke its own connection before any answer. This is the case of step 13. | 502 from Caddy | Asked what became of the message, and showed the reply. |
  | The backend was down. | 502 from Caddy, at once | The question got 502 too, so the page said that it could not find out, with the message field closed. A backend that knows no message was then started. After **Try again** the page said that the server cannot tell, and the message was back in the field. |
  | The page cancelled the waiting request, as it does when it is shown again. | Nothing: the request was cancelled | Asked, waited until the run had ended, and showed the reply. |
  | The connection went dead without a word, and 14 seconds later the page was told that it is shown again. | Nothing: the request was cancelled | Asked on the dead connection. Chrome gave that up after 10 seconds and sent the question on a new one. The page showed the reply 10 seconds after the return. |
  | Caddy had a limit of 2 seconds on the backend's answer, which the repository's configuration does not have. | 504 from Caddy | The question got 504 too, so the page said that it could not find out. After **Try again**, when the run had ended, it showed the reply. |

- **What Caddy sends with its own 502 and 504:** the status, `Server: Caddy` and `Content-Length: 0`, with no body. Nothing in it is the backend's error text, so the page takes it for a cut-off chat, as answer 5 of the design has it.
- **Caddy sent no request to the backend a second time.** Its documentation says that it tries again only when it is configured to, and the repository's configuration does not ask for it.
- **Caddy drops its request to the backend when Chrome's connection goes,** or when the page cancels. The stand-in saw its connection close at that moment, and its run went on. Step 13 saw that the real backend finishes its run too.
- **What this means for the PR:**
  - The repeat that #132 describes happens behind Caddy too. Before this PR, each of the five cases would have run the message twice.
  - The backend now starts one run for an ID. Step 20's tests show that for the real application, with two requests over HTTP. In this check the stand-in did the same, so it shows what Chrome and Caddy do, and not what the backend does.
  - A request that the page cancelled is not sent again. The entry on [the four questions](#2026-12-07-pr-d-the-four-questions-are-decided) had left that and Caddy's 502 and 504 for this step.
- **How it was tried:**
  - **Chrome 158,** headless, on the development machine, with the page of this branch as built, at the size of a phone.
  - **Caddy 2.11.9** with `caddy/Caddyfile.development`. Two things differed, so that nothing appeared on the screen and nothing was installed. Caddy listened on loopback only, without the redirect server and the admin endpoint. Chrome accepted Caddy's certificate by the keys of the certificates that Caddy presents, and not through an installed root.
  - **A relay between Chrome and Caddy,** which stands for the network between a phone and the machine. It passes on what it gets. When told, it resets Chrome's connections, closes them, or passes nothing more in either direction and tells nobody.
  - **A stand-in backend behind Caddy.** It speaks the chat request and the question of this PR, starts one run for an ID, and counts what arrives.
  - **Chrome's HTTP/3 was switched off,** so every request went through the relay. For the two cases over HTTP/1.1, its HTTP/2 was switched off too.
  - **Each case ran twice,** with the same outcome. The script of the check is not part of the repository.
- **Not checked:**
  - **The real backend.** A run that is held needs a model, so the stand-in took its place.
  - **A phone, Samsung Internet and Safari.**
  - **HTTP/3,** which Caddy offers. The relay passes TCP only.
  - **A dead connection over HTTP/1.1.** The relay stops passing what it gets, and the machine still answers for the connection. So the case shows only what Chrome finds out by asking over HTTP/2.
  - **A page that really goes away and comes back.** A headless Chrome's page is always shown, so the script gave the page the event that it gets on its return.
  - **A 504 under the repository's configuration.** That configuration sets no limit on the backend's answer, so the 504 was made with a limit added. The agent's reading, not tried: without that limit Caddy can give up only on connecting to the backend, and a backend on the same machine takes or refuses a connection at once.
- **Documents:** the developer guide names the cases in which Chrome sends again. The entry under [Not known yet](#not-known-yet) now asks about a phone's browser.
- **For the PR's description:** #132 asks that the PR says what was seen. The two tables and what they mean go there.
- **No code changed,** so no check of the code was run. The links of the documents were checked.

Step 25 is next. It is the design for #130, and it waits for the maintainer's word.

### 2026-12-07 PR D: step 25, the design for signing out on the server

The maintainer started the step with the words "commit and push step 24, then start step 25". Step 24 was committed and pushed first.

- **What was done:** the [design](#pr-d-signing-out-on-the-server) is written, with three questions for the maintainer ([Q10 to Q12](#q10-to-q12-decided-as-d37-to-d39)). No code was written.
- **What was read for it:** #130, `ApiAccessTokenFilter`, `AccessTokenCookie`, `SessionController` and their tests, the page's `signOut`, the backend standards, and how `AgentPersistenceIntegrationTest` holds a run and starts the application again.
- **What follows #130's candidate:** an ID for each sign-in in the cookie, the IDs that signed out kept over a restart, and a filter that refuses them.
- **What in the design is the agent's,** and the maintainer's to change:
  - the cookie's form, `<token>.<sign-in ID>`, and that a cookie without an ID is refused;
  - a SQLite database of its own for the table, and not a table in the food or workout database, or a file like the chat history;
  - the copy in memory, so that no request waits for the database;
  - that an ID is kept for good;
  - that a refusal sets no cookie;
  - the names of the classes.
- **Found on the way:** the case of answer 6. Refusing the old cookie has a price. A late answer can put that cookie in the place of a newer sign-in's, and the user then signs in once more. #130 does not name the case. It is Q12, so that it is decided with the design and no issue comes out of it.
- **Not tried:** nothing was run for the design. That a browser takes the cookie of a late answer was seen on 2026-11-29, in Chrome against a stand-in backend.
- **Checked:** the links of the documents.

The design waits for the maintainer's approval and for the answers to Q10 to Q12. Step 26 follows on the maintainer's word.

### 2026-12-08 PR D: the design for signing out is approved

The maintainer answered the report of step 25 with the words "all as proposed".

- **What the words decide:** the [design](#pr-d-signing-out-on-the-server) is approved (D36), and its three questions are decided as A (D37 to D39).
- **The agent's reading:** the words start step 26 too. The report that they answered ended with "Step 26 builds this once you approve; tell me also whether to commit and push the design." The maintainer approved, and said nothing about a commit. So step 26 was built, and nothing of steps 25 and 26 was committed or pushed.

### 2026-12-08 PR D: step 26, the server remembers who signed out

It is the backend's part of [#130](https://github.com/phanmi/tyler_agent/issues/130), built as the [design](#pr-d-signing-out-on-the-server) says.

- **What was built:**
  - **`POST /api/session` gives each sign-in an ID,** and the cookie holds it beside the token, as `<token>.<ID>`. A renewal keeps the ID.
  - **`DELETE /api/session` records the ID** of the cookie that the request carries, in the table `sign_out` of `sign-out.sqlite` in the workspace, and then expires the cookie. A sign-out that cannot be written fails with HTTP 500, and the browser keeps its cookie.
  - **`ApiAccessTokenFilter` refuses a cookie whose ID signed out,** with the usual 401, a log line of its own and no cookie. It asks `SignInService`, which read the table once at its start and answers from memory.
  - **A cookie without an ID is no longer the cookie.** A phone that signed in to a development machine before this step gets the token screen once.
  - **The model's file tools cannot reach the database.** `SignInService` names it as its own.
  - **The page's code is as it was.** One comment in `api.ts` and one in its test give the reason that the cancelling now has (D38).
- **Where the code differs from the design.** These are the agent's, and the maintainer's to change:
  - **`SignInId`, a record in `model/session`,** is not in the design's list of classes. It is the one place that knows the form of an ID. The cookie reads an ID through it, and the service and the DAO take and give IDs of that type.
  - **`SqlResources`, a helper in `dao`,** reads a DAO's SQL from the classpath. The food DAO and the workout DAO each have that code as a private method, and a third copy would have been repeated code. The two older DAOs keep their copies: changing them is outside #130, and the agent keeps away from the workout code because of the rule on #126 to #129.
  - **The service names four files and not one:** the database, and the three files that SQLite may write beside it (`-journal`, `-wal`, `-shm`). `SandboxedSqliteDataSource` gives out that list, which it had for its own checks. The reason is the agent's reading and was not tried: SQLite reads a journal that it finds beside a database, so a file tool that could write one could change what the table holds.
  - **The table has one column, the ID,** and recording an ID a second time changes nothing. Two tabs that sign out at the same moment both pass the filter, and both record.
  - **The setting is `session.database-path`,** with `sign-out.sqlite` as its default. The default is declared once, in `SessionDatabaseConfig`, and `SESSION_DATABASE_PATH` sets it through Spring's binding, as the workout database's is set.
  - **The log names a sign-in's ID** when it signs in and when it signs out. The ID proves nothing without the token.
- **Tests, each shown to fail without what it checks:**
  - **`SignOutIntegrationTest`,** over HTTP with the real application and the real worker. It plays the browser with the cookie that each answer set.
    - A chat with the cookie is held in its run, `DELETE /api/session` follows, and then the chat's answer arrives with the renewed cookie. The server refuses that cookie and the cookie from before the sign-out. The token then signs the browser in again while it still holds the refused cookie. This is the test that #130 asks for.
    - Of two sign-ins, one signs out. It is refused and the other is accepted, before and after the application is stopped and started again on the same workspace.
    - The real wiring refuses the file tools the database.
  - **Class by class:** `SignInIdTest`, `SignOutDAOSqliteTest` and `SignInServiceTest` on a real SQLite file, `SqlResourcesTest`, `AccessTokenCookieTest`, `ApiAccessTokenFilterTest` and `SessionControllerTest`. The last runs behind the real filter with the real service and table, and it has the sign-out whose write fails: the database's file is made a directory, as the food DAO's test does.
  - **How it was shown:** 17 changes to the code, one at a time, each with the tests that should catch it, and each put back afterwards. Among them: the filter never refuses a signed-out ID, the refusal expires the cookie, the service reads nothing at its start, the service writes the copy and not the table, the copy is written before the table, the controller expires the cookie before it records, every sign-in gets the same ID, a renewal gives another ID, any text counts as an ID, the token in the cookie is not checked, the sign-out check comes before the token header, and the service names no file or only the database. Every one made at least one test fail.
- **Chrome with two tabs,** through Caddy and against the backend of this branch. It ran twice, with the same outcome.

  | | Step | What was seen |
  |---|---|---|
  | 1 | Tab A opens Tyler. | The token screen. The browser holds no cookie. |
  | 2 | Tab A signs in with the token. | The app. The browser holds the cookie, for 90 days. |
  | 3 | Tab B opens Tyler. | The app, with no token screen. |
  | 4 | Tab B sends a chat. | The backend answers with 200 and the renewed cookie. The answer is kept back on its way to Caddy. |
  | 5 | Tab A signs out. | 204, and the token screen. The browser holds no cookie. |
  | 6 | The answer to tab B is let go. | Tab B gets 200 for its chat. The browser holds the cookie again, with the ID of the sign-in that signed out. |
  | 7 | Tab B opens Settings. | 401 with `WWW-Authenticate: TylerToken`, and the token screen. |
  | 8 | Tab A is loaded again. | 401 for both of its requests, and the token screen. The browser still holds the cookie. |
  | 9 | Tab A signs in again and is loaded once more. | 204 and a cookie with a new ID. The app, and 200 for its requests. |

  - **What it means:** Chrome takes the cookie of the late answer, as on [2026-11-29](#2026-11-29-pr-a-the-other-tab-goes-to-130). The server now refuses it, in both tabs. The backend's log has the line of a signed-out cookie for each refused request, and the token is in neither the backend's log nor Caddy's.
  - **How it was made:**
    - **Chrome 158,** headless, with two tabs of one profile, at the size of a phone.
    - **Caddy 2.11.9** with `caddy/Caddyfile.development`, on loopback only and without the redirect server and the admin endpoint. Chrome accepted its certificate by the keys of the certificates that Caddy presents, and no root was installed.
    - **The backend's jar of this branch,** started with the forwarded-headers setting of D13, on a workspace of its own. Its worker was the scripted one of the Java integration tests, so no model was called.
    - **A relay between Caddy and the backend** passed everything on, and kept the answer to the chat request back until tab A had signed out. That is what made the answer late. In `SignOutIntegrationTest` the run itself is held.
    - **The script is not part of the repository.**
  - **Also seen, and not new:** Chrome reports the `DELETE /api/session` as cancelled by the page after its 204. The page cancels its requests a second time once it has that answer, and the request's own signal is among them.
- **Checks:**
  - **`mvn clean test`:** 1,045 tests, no failure, 5 skipped. The skipped ones are in the file sandbox's and the key service's tests, and none of them is a test of this step.
  - **`npm run check`** from `frontend/`: exit 0, with 175 UI tests in 14 files.
  - **Python:** not run. Nothing of Python, of the worker protocol or of `contracts/agent/` changed.
  - **The links of the documents.**
- **Documents:**
  - **The developer guide:** the two rows of `/api/session`, the cookie's value, the rules for a cookie, a paragraph on why a sign-out is remembered on the server with what stays possible (D39), the new setting, and the sign-out database's configuration class. It no longer says that a request of another tab is not covered.
  - **[Use Tyler on a phone](../guides/PHONE.md)** loses the advice to close Tyler's other tabs first, and names the case of D39 among the reasons for the token screen.
  - **The file sandbox's document and the backend standards** name the sign-out database among the files of the application's own.
- **Not checked:**
  - **A phone, Samsung Internet and Safari.**
  - **A real model.** Both the test and the Chrome check use the scripted worker.
  - **The desktop app** was not started. It gets the empty database too. [The PC check](#the-pc-check) is made on the PR's last commit.
  - **A cookie without an ID in a browser.** The filter's and the cookie's tests have it.
  - **A SQL file that is there and cannot be read.** `SqlResources` turns that into a read failure, and no test makes it happen.
- **Found on the way, and outside the six issues:** the food database and the workout database are not named as files of the application's own, so the path check of the model's file tools does not refuse them. This was read in the code and not tried. It was so before PR D.

Step 27 is next, on the maintainer's word.

### 2026-12-08 PR D: step 27, the food calendar's two faults

The maintainer started the step with the words "commit and push steps 25 and 26, then start step 27". Steps 25 and 26 were committed and pushed first, as three commits: the design as it was proposed, the code with its documents, and the record of the approval and of step 26.

It is [#136](https://github.com/phanmi/tyler_agent/issues/136). The change is in the page only.

- **Asked first:** [Q13](#q13-decided-as-d40). The issue's first criterion allows a confirm during a read of the day to delete, or to say that it did not. The maintainer chose that it deletes (D40).
- **What was built:**
  - **A confirmed delete deletes what its confirmation names,** whether or not the day is ready. `confirmDelete` in `useFoodDay.ts` asked whether the day was ready, closed the dialog and did nothing when it was not. That question is gone. The day is read anew after the delete, and a read that was started before is not shown.
  - **The same holds when the read of the day failed** behind the open confirmation. That was the second way in which the day was not ready.
  - **Opening a confirmation still needs a day that is ready.** Nothing can be asked for from a list that is not shown.
  - **The calendar reads its day again after an answer that is an error.** `handleSend` in `App.tsx` did so after an answer, and the recovery after a cut-off chat does it when the server says so. The three places now call one function, `readRecordsAgain`.
- **What is left as it was:**
  - **A cut-off chat** reads the day when its recovery says so, and not at once. A test of the cut-off chat fails when the day is read at once.
  - **A date that the user chooses behind an open confirmation** closes the confirmation, and nothing is deleted. The user did that, and a test has it.
- **Tests, each shown to fail without what it checks:**
  - **`FoodCalendar.test.tsx`:**
    - A record, and the day, are confirmed while the day is being read again. The delete goes out for what the confirmation named, the dialog closes, and the day is read anew and shows what the server then has. With the old question back, both fail.
    - A record is confirmed after the read of the day failed behind the confirmation. With a confirm that does nothing when the read has failed, only this test fails.
  - **`ChatCalendar.test.tsx`:** the chat request fails with what the backend answers when a run saved a meal and then failed, HTTP 502 and the text that names the Calendar. The error is shown and the day is read a second time. Without the new call it fails.
- **Checks:**
  - **`npm run check`** from `frontend/`: exit 0, with 179 UI tests in 14 files.
  - **Java and Python:** not run. Nothing of them changed.
  - **The links of the documents.**
- **Documents:** the developer guide says that the calendar reads its day after an answer that is an error too, and what a confirmation does through such a read.
- **Not checked:**
  - **A browser.** Both faults were read in the code, and the tests drive the real components in jsdom. Neither was tried in Chrome or in the desktop app.
  - **A real run that saves and then fails.** The test gives the page the backend's answer for it.
- **Not changed:** the text of #136. Its first criterion can now read: "Confirming a delete while the day is being read again deletes the target that was captured when the confirmation opened (D40)." The issue also still speaks of a small PR of its own.

Step 28 is next, on the maintainer's word.

### 2026-12-08 PR D: step 28, the development launcher ends when it is stopped while Vite starts

The maintainer started the step with the words "commit and push step 27, then start step 28". Step 27 was committed and pushed first, as two commits.

It is [#137](https://github.com/phanmi/tyler_agent/issues/137). The change is in `frontend/scripts/dev.cjs`.

- **Seen first, on the code as it was:** the fault is real. The issue had it from the code only.
  - **How:** the real launcher was started with the real backend and the real Vite. A script ended the backend's process at the moment the launcher said that the backend was ready, which is the moment before it starts Vite. The launcher stops itself then, through the same `stop` that Ctrl+C calls.
  - **What happened:** the launcher said that the backend had exited, and 65 ms later Vite said that it listened. 15 seconds later the launcher still ran, and Vite still accepted connections on its port.
- **Read in Vite 5.4.21:** its `close` stops an HTTP server only when that server has begun to listen. A close that comes during the start leaves the server to start afterwards. So closing during the start, and closing once more after it, were not chosen.
- **What was built:** `stop` waits until the front server's start has ended, whichever way, and closes the front server then. The launcher keeps the start's promise for that. A front server is no longer closed while its start is under way, and the comment on what a front server is says so.
- **The other two modes,** which the issue had not looked at:
  - **`npm run preview`** goes through the same `main` and the same Vite front server, and had the fault for the same reason. It was run after the change only.
  - **`npm run phone`** has no such moment. The start of its front server is not async: it returns with a Caddy process that `close` can end. This was read in the code and not run.
- **Tests, each shown to fail without what it checks.** They are in `dev-launcher.test.cjs`, and they run the real `dev.cjs`.
  - **Ctrl+C, and the end of the backend, while the front server starts.** The launcher ends with exit code 0, or 1, and at that moment the front server's listener is closed and the backend is killed. Without the wait both fail. They fail too with a launcher that does not wait and closes once more after the start.
  - **A front server that fails to start.** It is closed, and the launcher says why and ends with 1. No test had this. It fails with a stop that passes the start's failure on.
  - **What stands in for Vite:** a front server with a real listener, whose start the test holds. Its close stops only a server that listens, as Vite's does. The launcher gets it where it gets its front server for a phone, from a module, and treats every front server alike.
  - **Why not Vite itself:** the tests run the launcher in a context of its own, and Node gives such a context a module for `import('vite')` only with its `--experimental-vm-modules` flag. This was tried.
  - **The test support** can now give the launcher a started backend and modules of the test's own, and keeps a getter and a setter of the `process` that the launcher sees. The launcher's other tests use it as before.
- **The real launcher after the change,** with the same script:
  - **Stopped while Vite starts,** twice: Vite said that it listened, and about 50 ms later the launcher ended with exit code 1. Nothing accepted a connection on Vite's port.
  - **Stopped after Vite had started:** the launcher ended with exit code 1, and nothing listened. That is the stop as it was before.
  - **`npm run preview`, stopped while Vite starts:** the same as in the first.
  - **Also seen:** Vite still prints its address before the launcher closes it, because the launcher waits for the start to end.
- **Checks:**
  - **`npm run check`** from `frontend/`: exit 0, with 179 UI tests, 55 start-up tests and 3 version tests.
  - **Java and Python:** not run. Nothing of them changed.
  - **The links of the documents.**
- **Documents:** the developer guide says what stops the launcher, and that a stop during the front server's start waits for it.
- **Not checked:**
  - **Ctrl+C in a terminal.** On Windows, Node cannot send it to another process. The test calls the handler that the launcher sets for it, and the real runs stopped the launcher through the end of the backend.
  - **`npm run phone`,** and any system other than Windows 11.
  - **`npm run preview` on the code as it was.**
- **Not changed:** the text of #137. Its note on the other two modes is answered above.

The steps of PR D are built. [The PC check](#the-pc-check), `/code-review` and the PR follow on the maintainer's word.

### 2026-12-08 PR D: the PR is opened, and the two reviews are decided

The maintainer asked for step 28 to be committed and pushed, for a PR, and for `/code-review` after it. `CLAUDE.md` asks for the review before the PR. The maintainer chose the other order.

- **PR D is [#145](https://github.com/phanmi/tyler_agent/pull/145),** "Run a chat message once and sign out on the server (PR D of #123)". Its description closes the six issues of D34 and says what step 24 saw. It does not close #123: the check on an iPhone is open, and closing #123 is the maintainer's. The merge closed #123 all the same, as the [entry on the merge](#2026-12-08-pr-d-the-merge-and-123-is-opened-again) says.
- **The PC check, part 2.** On the PR as it was opened, CI's "Windows packaged smoke" job passed, and so did "Build and test" and "Backend container smoke". That was the first run of PR D's tests on Ubuntu.
- **Two reviews** read the PR as it was opened: an automated one with two findings, and `/code-review` with six. One of the six is the automated review's second, so there are seven. `/code-review` left two more out because this record has them as decided: D32, and the two older DAOs' own copies of the code that reads SQL.
- **Each finding was checked against the code** and went to the maintainer with its options. The maintainer decided all seven in the words "all as proposed, post them and apply the fixes" (D41). The agent takes these words for the comments on the PR and for the changes in the working copy, and not for a commit.

| | Finding | From | How it was checked | Decision | What was done |
|---|---|---|---|---|---|
| 1 | A question about a message holds a request thread until the message's run has ended. The page gives its question up and asks anew each time it is shown again (D35), and the thread of the question that was given up keeps waiting. | The automated review | Read in the code. The wait ends with the run: after the lane's queue wait plus the run's time limit at the latest, which is 30 seconds and 5 minutes by default. Tomcat runs with its default of 200 request threads, so using them up takes about 200 returns to the page while one run goes on. That was not tried. | A | The wait stays. Its bound is in the comment of `awaitEnd` in `ChatMessageRuns` and in the developer guide's table of endpoints. |
| 2 | "Clear conversation" is open while a cut-off message is settled, so what the server says about the message can land on an emptied screen. | Both reviews | A throwaway test on the real components: the button was open while the page asked, and an answer after the clear left Tyler's reply alone on the screen. On the server a clear waits in the conversation lane behind the run. `main` has the same button beside a recovery that reads the conversation again, and PR D makes the wait as long as the run. | A | `App` closes the button until the recovery is idle again, as it does the composer. |
| 3 | After a cut-off chat, Tyler's reply can be shown twice. | `/code-review` | A throwaway test on the real components: when the answer landed and the page was shown again before React had drawn the screen anew, the page asked a second time and showed the reply twice. The review named the other order: the return first, and the answer before React has run the effect's cleanup. That gap is there only when React hands control back between its commit and the cleanup, and it was not made. Nothing is saved twice in either order. | A | In `useCutOffRecovery`, the first of a reload's success and the return to the page stands. After a success the return starts no reload. At the return the reload is abandoned at that moment, and no longer only in the effect's cleanup, so an answer that lands next is not used. The return still starts a failed reload anew. |
| 4 | After a cancelled chat, the reason for a failed run is not shown: the page shows one of its own two lines, and not, for example, that the provider refused the key. | `/code-review` | Read in the code: it is the table of the approved design, and the answer to the question has no error text. A bare Electron 44.3.0 window that was minimized and brought back reported `hidden` and then `visible`. So this reaches the desktop app, where the error's text stood before PR D. The app itself was not tried. | A: won't fix | Nothing. The line that is shown is true, and a message that is sent again and fails again shows the reason. |
| 5 | A write that a validator refused counts as one that may be saved. | `/code-review` | It is D33. | Decided before | Nothing. |
| 6 | Settings can say that the browser is still signed in when the server has signed it out. | `/code-review` | Read in the code: `SessionController` has the sign-out recorded before it answers. When the answer is lost, the request fails in the browser and the card said "Could not sign out, so this browser is still signed in", while the filter refuses the cookie from then on. Before PR D a lost answer left a cookie that the server still took. | A | The card says "Could not confirm the sign-out, so this browser may still be signed in. Check the connection and try again." The phone guide has the new sentence, and says to tap Sign out again. This changes one sentence in point 2 of the [design for signing out](#pr-d-signing-out-on-the-server). |
| 7 | `ChatMessageRuns` writes the error code `REQUEST_CANCELLED` as a string. | `/code-review` | Read in the code: PR D added this one, and nine more are in `ConversationLane` and `PythonWorker` from before. `CLAUDE.md` asks for named error codes. | A | `ProtocolException.REQUEST_CANCELLED` names the code, and the three classes use the name. The other codes of the protocol stay strings. |

- **New tests:**
  - **Finding 2,** in `ChatCutOff.test.tsx`: the button is closed while the page asks and while it could not find out, and open once the message is settled.
  - **Finding 3,** in `ChatCutOff.test.tsx`, both inside one `act`, in which React draws nothing: the answer and then the return give one question and one reply. The return and then an answer to the old question give a question that is given up at the return itself, a second question, and one reply.
  - **Finding 6,** in `SessionGate.test.tsx`: after a sign-out that the stand-in server took and whose answer was lost, the card claims no sign-in, and the next press of Sign out shows the token screen. The two tests that expected the old sentence expect the new one.
- **Shown to fail.** The code was changed in one place at a time, the tests were run, and the change was taken back:

| What was changed | The tests that failed |
|---|---|
| `useCutOffRecovery` as it was before the fix | Both tests of finding 3. |
| The return also starts a reload after a success. | The test with the answer first. |
| A success does not mark the reload as over. | The test with the answer first. |
| The return does not abandon the reload at once. | The test with the return first. |
| The button is closed while Tyler thinks only. | The test of finding 2. |
| The button and the composer are closed only while the page asks. | The test of finding 2, and three tests of the composer. |
| The card's old sentence | The three tests that expect the new one. |
| Another value for `ProtocolException.REQUEST_CANCELLED` | One test each of `ChatMessageRuns`, `ConversationLane` and `PythonWorker`, which expect the code as a string. |

- **Checks:**
  - **`mvn clean test`,** three runs on the same code: two had 1,045 tests, no failure and 5 skipped. The one between them had one failure, which is under "Seen besides". Finding 7 adds no test: the three tests above hold the code's value.
  - **`npm run check`** from `frontend/`: exit 0, with 183 UI tests in 14 files, 55 start-up tests and 3 version tests.
  - **Python:** not run. Nothing of it changed.
  - **The links of the documents.**
- **Documents:** the developer guide says that "Clear conversation" is closed with the composer, that the first of an answer and the return stands, and how long a question can hold its thread. The phone guide has the card's new sentence, and names "Clear conversation" beside the message field in its two lines about a cut-off message.
- **On the PR:** a reply in each of the automated review's two threads, a comment for each of findings 3, 4, 6 and 7, and the description's table of the seven findings. Each has the options and the decision.
- **Not checked:**
  - **A browser,** for findings 2, 3 and 6. Their tests drive the real components in jsdom.
  - **The second order of finding 3 as it happens in a browser.** The test shows that the question is given up at the return, which closes the gap.
  - **The desktop app itself,** for finding 4.
  - **A server that runs out of request threads,** for finding 1.
- **Seen besides:** one of the three Java runs failed in `FileSandboxTest.rootReplacedByAnotherDirectoryIsRejectedOnEveryPlatform`, which expects the sandbox to refuse a workspace folder that another folder has replaced. PR D changes neither that test nor `FileSandbox`.
  - **Why it can fail:** on Windows a folder has no file key in Java, so `FileSandbox` knows its workspace folder by the folder's creation time. A folder that takes the place of another within one tick of the clock gets the same creation time, and is taken for the old one.
  - **How often:** a small Java program moved a folder away and made a new one in its place, 300 times in a run. One of two runs had one pair with the same creation time.
  - **Not acted on.** It is outside the six issues.
- **Not changed:** the texts of the issues.

### 2026-12-08 PR D: the merge, and #123 is opened again

The maintainer asked for the fixes to be committed and pushed, and merged PR D. The merge closed #123, which this record and the PR's description say it does not. The maintainer then asked for #123 to be reopened, and for this entry in a PR of its own.

- **The fixes went up as two commits:** the first has the code, the tests and the two guides. The second, the PR's last commit, has the entry before this one.
- **On the PR after the push:** a reply in the thread of each of findings 1, 2, 3, 4 and 7, and a comment for finding 6, say what was done. The description names the findings that the first commit changes. The maintainer's words were "commit and push". The agent had named the replies and the description as what follows the push, and posted them on those words.
- **The automated review read the PR's last commit** and [found nothing new](https://github.com/phanmi/tyler_agent/pull/145#pullrequestreview-6247406012). It has finding 1 as accepted and not removed: a question still holds its request thread. It has finding 2 as fixed, and it read the changes for findings 3, 6 and 7. It ran no tests of its own.
- **CI on the last commit:** the three jobs passed. "Windows packaged smoke" was still running when the PR was merged, and passed two minutes after the merge.
- **The merge:** the maintainer merged PR D on 2026-12-08. It closed #130, #132, #133, #134, #136 and #137, as D34 asks. CI ran on `main` for the merge, and its three jobs passed.
- **The PC check on the last commit:**
  - **Part 1:** the maintainer has not said whether the desktop app was started from the branch.
  - **Part 2:** "Windows packaged smoke" passed, after the merge, and again on `main`.
  - **Part 3:** `npm run check` passed on the code of the first of the two commits, as the entry before this one says. The second changes this document only.
- **How #123 was closed:** the PR's description said "It does not close #123". GitHub takes the word "close" before an issue's number as the order to close that issue, whatever stands around the two. So it counted #123 among the issues that the PR closes, and closed it five seconds after the merge. The sentence was the agent's.
- **#123 is open again (D42).** The agent reopened it on the maintainer's word, with no comment on the issue.
- **Corrected here:** the entry before this one says of the PR that it does not close #123. It now points to this entry.
- **Not changed:** the description of the merged PR, which still has the sentence, and the text of #123.
- **Still open in #123:** the check on an iPhone, and the size of the smallest supported iPhone, as the [entry of step 15](#2026-12-03-step-15-the-check-on-the-galaxy) has them. #123 stays open until its iPhone criteria are checked (D43), and D44 says what counts as checked. Part 1 of the PC check for PR D is not reported, as this entry says above.
- **After this work:** the code and the documents of steps 1 to 28 are on `main`. Switching the server on comes next, and it is not part of #123. [Not known yet](#not-known-yet) has what only a real host, and the Galaxy against it, can show.

### 2026-12-08 The entry on the merge: its PR, and the reviews

The entry above came in a PR of its own, [#146](https://github.com/phanmi/tyler_agent/pull/146). `/code-review` read it before the PR was opened, and the automated review read the PR.

- **`/code-review` checked the entry's facts** against git and GitHub, and found them to hold. It made six findings on the wording. Each went on the PR as a comment with its options, and none was applied before the decision.
- **The automated review** made the same findings and no other. It has the third and the fourth as one.
- **CI** passed on the PR as it was opened, with "Windows packaged smoke" among its three jobs. That is part 2 of the PC check. Parts 1 and 3 were not made: the PR changes this document only.
- **The maintainer decided** all six in the words "all as proposed, A1 for finding 5".

| | Finding | Decision | What was done |
|---|---|---|---|
| 1 | Three lines of the plan were out of date since PR D, and the entry on the merge sends the reader to them: PR D's place in the order, what the page does about a chat request that waits for ever, and what signing out relies on in Safari. `/code-review` named two, and the third was found while they were checked. | A | "The split" says that D came last. In "Not known yet", the entry on a waiting request says what the page does since step 21, and the entry on Safari's cookie says what the cancelling is still for (D38). |
| 2 | The entry named commits by their SHA. `CLAUDE.md` keeps a SHA to the migration's execution record, and this document had none. | A | The commits are named in words. |
| 3 | "Left of this work" left out the size of the smallest supported iPhone, and part 1 of the PC check for PR D. | A | Both are named. |
| 4 | "Left of this work" named switching the server on, which is not part of this work. | A | The bullet is two: what is still open in #123, and what comes after this work. |
| 5 | D42 said that nothing states what ends #123, and gave the agent's reading. "Waiting for a decision" said that nothing waits. | A, with answer A1 | [Q14](#q14-decided-as-d43) has the question and its three answers, and D43 has the one that was chosen. D42 lost the reading. |
| 6 | D42 said that D14 put off the check on an iPhone. D14 is about step 9 only. | A | The sentence left D42 with finding 5. Q14 says what D14 left out, and that step 15 still asks for an iPhone. |

- **The automated review read the PR again,** with the six changes in it. It has its earlier findings as resolved, and made one new finding. CI passed on that commit too.
  - **The finding:** Q14 read "its iPhone criteria" as five criteria of #123, and left out the one on the on-screen keyboard.
  - **Checked against #123:** it holds, and it is wider. The agent had taken the criteria that name an iPhone or all three browsers. The criteria on the keyboard, on signing in and out, and on a cut-off chat name no phone, and an iPhone can fail each of them.
  - **The options:** A, name the check that has to be made and no list. B, add the keyboard criterion to the list. C, leave the five.
  - **The maintainer chose A,** in the words "A, commit and push, and reply" (D44). Q14 names the check in the place of the list.
- **Checks:** the links of the documents. No code changed, so the checks of `CLAUDE.md` for code were not run.
- **Not changed:** the text of #123, and its boxes.
