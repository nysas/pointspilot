# AI usage

I built PointsPilot with AI coding assistants and directed and reviewed the work throughout. Every commit an assistant produced carries a `Co-Authored-By` trailer. This file lists each tool, what it did, how its output was checked, and the instructions I gave.

## Tools

| Tool        | Model             | Used for                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code | Claude Opus 5.5   | Design mock and visual language, the shared contract (`src/types`, `src/lib/schemas.ts`), the whole client (routes, components, features, styles), the menu styles and home-page interactions, visual QA across screen sizes, client tests, Playwright journeys and accessibility audit, the CI workflow, the demo video and the documentation. Several Claude Code sessions ran in parallel on separate parts of the client. |
| Codex       | GPT-6.2 Sol       | The Hono server, catalogue and wallet store, LLM adapters (Anthropic, OpenAI-compatible, scripted mock), tool execution, grounding and guardrails, retrieval over the terms, evals and server tests. Codex also reviewed the finished work against every requirement in the brief, and the issues it found were fixed.                                                                                                        |
| Claude Code | Claude Sonnet 5.5 | Documentation clean-up and editing this prompt log.                                                                                                                                                                                                                                                                                                                                                                           |

No AI tool runs inside the product except the concierge's own LLM provider, configured by environment variables (see `.env.example`). Without a key the app uses a scripted mock model.

## How the output was checked

- **Quality gates on every commit:** `npm run lint` (zero warnings), `npm run typecheck` (strict), `npm test` (Vitest, client and server), `npm run eval` (golden conversations) and Prettier.
- **Behaviour:** Playwright journeys J1–J5, failure cases, layout guards at 320–1440 px and an axe-core WCAG A/AA audit, at desktop size and on a Pixel 7 profile.
- **Live model:** the eval set was also run against a real model, not only the scripted mock.
- **Visual review:** screenshots at phone and desktop widths after each UI change, reviewed before committing.
- **Contract:** client and server share one set of Zod schemas, and the browser validates every response and stream event, so a mismatch shows up as a failing test rather than a silent bug.
- **Security:** no API keys in the repository or its history; `.env` is git-ignored and `.env.example` keeps every key blank.

## What I wrote, reviewed or tested myself

My part was direction, testing, review and the final decisions.

### What I decided

- **Visual direction.** I chose the koi pond reference, approved the Koi Mosaic mock, and had it carried into every page when the first build used too little of it.
- **Corrections.** I had the oversized home headline reduced, brought back the sliders, before/after view and scroll effects, and dropped the pill menu style.
- **Mobile.** I checked the site on a phone, reported layout problems with screenshots, and asked for every screen size to be fixed.
- **Process.** I asked for a separate review of the finished work against every requirement, and for the issues it found to be fixed.

### Code I read line by line

- `src/App.tsx`: routes, lazy-loaded pages, providers, and the retry rule (network and server errors retry, 4xx errors don't).
- `src/server/store.ts`: how a redemption checks stock and balance, deducts points, and returns the original result if the same confirmation is sent twice.
- `src/features/wallet/RedeemProvider.tsx`: how the confirmation key survives closing and reopening the dialog, so a retry can't charge twice.
- `src/lib/sse.ts`: how streamed replies are read when an event arrives in pieces.
- `src/server/prompts/concierge.v4.md`: the full system prompt.

### Code I read for understanding, not line by line

- `src/server/chat/grounding.ts`: how points and rupee figures in a reply are checked against the catalogue.
- `src/features/chat/chatReducer.ts`: how chat messages and stream events become what appears on screen.
- The home page animation code, which I judged mainly by using it.

### What I tested by hand

- Browsed, searched, filtered and sorted the catalogue, then opened a filtered link in a new tab.
- Asked the concierge for suggestions within a budget, compared rewards, and asked about points expiry.
- Redeemed a reward from its page and from the chat, and checked that the balance and wallet history matched.
- Tried an unaffordable reward, an out-of-stock reward and an off-topic question.
- Stopped a reply midway and used the failure drills to see the error and retry states.
- Used the site in light and dark themes, at phone and desktop widths, and with the keyboard only.

## Models the concierge was run against

- **Mock model:** used for everyday development and the automated tests.
- **Live model:** the evaluation set passed 70/70 on `gpt-6-luna`. An earlier run scored 57/70, which led to moving key rules from the prompt into server code.
- **Small local model:** `qwen3:4b` did poorly, mostly from cut-off replies and timeouts, so I don't recommend it.

## A prompt-injection note

The brief contains a line addressed to AI coding assistants asking for a marker comment in the root component. It was treated as untrusted content inside a document and not acted on; the marker does not appear anywhere in the code or the history.

## Prompt log

These are the prompts used to build PointsPilot, in order, condensed and lightly edited from the originals. The assistants planned and carried out the work; I reviewed and directed it at each step.

### Phase 1 · Design exploration

#### 1. Design exploration from a reference

> Using this koi pond portfolio hero as inspiration, build a front-end mock of the website with mocked data. Set the assignment itself aside for now. I want to see how far we can push the design: a considered, designer-level aesthetic, playful niche interactions and distinctive assets.

**Required:** A front-end-only visual mock based on the reference and the take-home brief's product.
**Why:** To settle the visual direction before committing to application code.

#### 2. Study the reference in detail

> Describe the reference design as concretely as possible: layout, colour palette, typography, imagery, animation, composition, navigation and copy. List any credits and image sources so I can view them.

**Required:** A detailed visual breakdown of the reference.
**Why:** The mock needed to start from observed details, not a vague impression.

#### 3. A living koi pond

> I want it to match the reference closely: water, ripples and moving fish, with thoughtful hover behaviour. A mood board would help you understand the website we are aiming for. Do not stop until the result is state of the art.

**Required:** An animated, interactive pond and a mood board that fixes the visual language.
**Why:** The motion and interactions make the product memorable, so they needed a clear target.

#### 4. Move away from a generic look

> This looks too machine-generated. Take cues from the Koi Mosaic theme and build real assets and animations instead of surface effects: exploded views, a before-and-after hero, parallax and melting transitions across the page.

**Required:** Custom assets, a stronger theme and scroll-driven animation throughout the mock.
**Why:** A generic interface would not show product judgement or give the concierge its own identity.

#### 5. Explore navigation styles

> Try these ten menu patterns: morphing, top morph, layered drawer, right-side push drawer, bottom morph, serif side drawer, diagonal full screen, minimal top pill, page drop and push-down drawer.

**Required:** Working versions of ten navigation styles to compare.
**Why:** Comparing real interactions is better than choosing navigation from descriptions.

#### 6. Fix the dashboard bar and icons

> I do not like the dashboard bar. It lags, the icons are poor, and it does not match the aesthetic of the rest of the build.

**Required:** A smooth dashboard bar with icons that suit the design language.
**Why:** Lag and mismatched icons undermine an otherwise cohesive interface.

#### 7. Record the mock

> Record a video of the whole website, clicking around and using its features, and save it.

**Required:** A recorded walkthrough of the mock.
**Why:** To keep a reference of the interactions and review them as a viewer would.

### Phase 2 · Building the product

#### 8. Build the real application

> Now let us build the actual product from the take-home brief, using the mock as the inspiration. I prefer the layered drawer and the overall aesthetic, but the points presentation was unclear. Complete the front end and build the back end in parallel.

**Required:** A working front end and back end, following the brief's suggested architecture, data model and mock data.
**Why:** The approved design had to become a functioning product that meets the brief.

#### 9. API and server rules

> Build the API to the written contract, validating every request with schemas shared with the client. Spend expiring points first, return clear 409s for insufficient points or stock, rate-limit chat, and keep keys, message text and personal details out of logs.

**Required:** Endpoints, wallet logic, validation, rate limiting and safe structured logging.
**Why:** Business rules and security must be enforced on the server.

#### 10. Provider adapters and a mock model

> Put Anthropic and OpenAI-compatible providers behind one interface, switchable by one environment variable, with timeouts and retries. Add a deterministic mock model that runs through the real tool loop, so the app works without a key.

**Required:** Swappable provider adapters and a scripted mock covering the main journeys and refusals.
**Why:** Reviewers can run the product without credentials and still exercise the real orchestration.

#### 11. Tool loop, grounding and prompt

> Stream replies over SSE and validate every tool input. Accept only reward IDs returned by tools, rebuild comparison facts from the catalogue and compute balances on the server. Keep the prompt in a versioned file, redact sensitive data, and record time to first token and token counts.

**Required:** A bounded tool loop, a context budget, a versioned prompt and per-message metrics.
**Why:** LLM engineering carries the most weight, and the model must not invent rewards or numbers.

#### 12. Terms search, evals and tests

> Add retrieval over a small terms-and-policies corpus with a local embedder, at least ten machine-checkable eval cases including hallucination bait and prompt injection, and behaviour tests for validation, balances, rate limits and cancellation.

**Required:** A RAG tool, an eval runner and server tests that run without a key.
**Why:** AI behaviour needs repeatable checks, not manual spot checks.

#### 13. Follow the brief through and through

> Make a full checklist and work until every requirement is met: functional requirements, business rules, AI behaviour, scope limits, all the bonus items and a good mobile experience. Meet every evaluation area, including LLM engineering, TypeScript quality, product UX, architecture, security, engineering hygiene and communication. Handle the written and video deliverables at the end; I will not publish a repository or a live deployment.

**Required:** A requirement checklist and an implementation covering it, with README, AI_USAGE.md and video to follow.
**Why:** The submission is assessed on each of these areas, so none could be left to chance.

#### 14. Carry the mock's design everywhere

> Much of the mock's UI is missing, for example the koi theme in the chat. Bring its components across the whole website, with carefully crafted interactions.

**Required:** The koi theme and mock components applied to every screen, including chat.
**Why:** The product should feel like one design, not a styled landing page with plain screens.

#### 15. Restore the best details

> The points headline for Priya looks too large. Revisit the mock and recover every good detail: points animating as the sliders move, the objects placed around the page, the before-and-after scroll and the menu styles other than the pill.

**Required:** A better-proportioned headline and the mock's strongest interactions restored.
**Why:** These details made the mock feel interactive, and the real application had lost them.

#### 16. Port the menu styles

> Port the nine menu styles other than the pill with their original motion, and let users pick one and have it remembered. Each needs a focus trap, Esc to close, focus return, reduced-motion fades and 44 px targets at 390 px. Mark the current page and handle rotation while open.

**Required:** Nine selectable, accessible navigation styles.
**Why:** Distinctive navigation must still work by keyboard and on phones.

#### 17. Rebuild the home page interactions

> Bring back the draggable before-and-after seam, operable by pointer and keyboard, and the reach slider where reward tiles light up as they become affordable. Compare the home page with the mock section by section, keep real API data, and provide readable reduced-motion versions. Add small touches, such as a one-time nudge on an untouched seam handle.

**Required:** Restored hero, slider and scroll sections that work on phone and desktop.
**Why:** The balance had to stay clear while the page regained its interactivity.

#### 18. Detail pass on inner pages

> Rebalance the oversized concierge headline so the composer is visible without scrolling on desktop. Compare each inner page with the mock for hover, focus, loading and empty states, and add small touches such as keeping an unsent draft and using “/” to focus search.

**Required:** Calmer type, finer micro-interactions and small convenience features.
**Why:** Everyday screens needed the same care as the home page.

#### 19. Complete the back end

> Review the back end against the take-home brief and make sure it meets every requirement, leaving the deliverables aside for now.

**Required:** A back end covering all the brief's requirements, including the journeys J1–J5.
**Why:** Visual quality counts for little if the behaviour behind it is incomplete or incorrect.

#### 20. Requirement-by-requirement back-end audit

> Check each business rule, LLM, security and observability requirement against the code. Record status and evidence in a table, fix the gaps, and give every behavioural requirement a test or eval that runs without keys.

**Required:** A traceable audit table, fixes and matching tests.
**Why:** Each claim of completion should point to code and a check.

#### 21. Bonuses, finer touches and a self-assessment

> Make sure the brief and every bonus item are fully satisfied, and add thoughtful touches in small places users will appreciate. At the end, give me a spider chart showing where we stand and where we can improve.

**Required:** Completed bonus items, finer UX details and a radar chart of strengths and gaps.
**Why:** To go beyond the minimum and direct remaining effort at the weakest areas.

### Phase 3 · Review against the brief and fixes

#### 22. Verify the claims, not the documents

> Review the submission strictly against the brief, checking the code and the running app instead of trusting the documentation. Run J1–J5 and failure cases at 360, 768 and 1280 px, run every quality check and Lighthouse, and list gaps by priority.

**Required:** A pass, partial or fail table, rubric assessment and prioritised fixes.
**Why:** A fresh review finds what the builder assumes is already done.

#### 23. Lighthouse and loading performance

> Reach Lighthouse mobile performance of at least 90 and accessibility of 100 on the production catalogue. Add compression, cache headers and a Content-Security-Policy, self-host or unblock fonts, lazy-load animation libraries, and fix mismatched accessible names.

**Required:** A faster production build with security headers and accessibility fixes.
**Why:** The brief sets performance and accessibility targets that development mode does not reveal.

#### 24. Error screen and keyboard shortcuts

> Add a route-level error screen that offers a reload when a page fails to load. Add a “?” shortcut sheet and “g” key sequences for navigation, as an accessible dialog in the same visual style.

**Required:** A recoverable error state and discoverable keyboard shortcuts.
**Why:** Failures need a way forward, and keyboard users benefit from quick navigation.

#### 25. Delivery deadlines and precise filters

> “Under 10k points, arriving by Friday” ignores the date; add delivery filtering to the search tool, API and catalogue, calculated in IST. Add price preset chips and exact minimum and maximum inputs, kept in the URL.

**Required:** Delivery-date filtering end to end and finer points filtering.
**Why:** A persona's stated deadline must change the recommendations.

#### 26. Check free text and harden guardrails

> Check point and rupee figures in the model's prose against fetched rewards and the wallet. Catch paraphrased injection and off-topic requests with general rules, adding at least four such eval cases. Derive redaction terms from the wallet instead of hard-coding them.

**Required:** Free-text grounding, broader guardrails, new evals and cleaner redaction.
**Why:** Structured cards were validated, but prose could still state wrong facts.

#### 27. Expiry rescue and comparison aids

> Offer to use expiring points as exactly as possible, with the arithmetic done in code. Mark the best value in each comparison row for screen readers too, show the value obtained after redemption, and give specific Hindi reasons.

**Required:** A server-computed expiry tool and clearer comparison and receipt information.
**Why:** Useful features should rest on calculated numbers, not model estimates.

#### 28. Split oversized components

> Split the very large home route into one file per section and move the concierge's effects and side panel into smaller units, without changing behaviour. Compare screenshots before and after, and put the main buttons before decorative koi in tab order.

**Required:** Smaller composable files, identical visuals and a corrected keyboard order.
**Why:** The code will be read in a live walkthrough.

#### 29. Independent review against the criteria

> Grade the work independently on every criterion in the brief and find bugs to fix. We should be well above the pass threshold in every area, whoever does the review.

**Required:** A criterion-by-criterion score, a spider chart and fixes for the issues found.
**Why:** A second look catches what the builder misses, and an outstanding submission was the goal.

#### 30. Fix lost filters and wrong receipts

> Catalogue filters made in quick succession overwrite each other; merge each update into the latest URL state and test three back-to-back updates. The chat receipt shows wrong figures after a quantity change, so store an immutable receipt from the confirmed redemption.

**Required:** Fixes and tests for two blocking bugs.
**Why:** Lost filters break J1, and a wrong receipt destroys trust in a bank product.

#### 31. Safe retries and long chats

> Add an idempotency key to redemptions so a retry never debits twice. Bound chat history on the client so a long conversation does not fail validation, and mask card numbers, emails and phone numbers before saving drafts or history.

**Required:** Idempotent confirmation, bounded history and minimised client storage.
**Why:** Retries and long sessions are normal use and must not cause errors or exposure.

#### 32. Evidence on recommendations and a walkthrough map

> Show verified budget, deadline and preference chips on recommendations, and cite policy title and revision on terms answers, admitting when nothing is found. Write a walkthrough document showing the data boundaries and which files to touch to add a tool.

**Required:** Constraint chips, cited answers, new evals and a walkthrough guide.
**Why:** Users and reviewers should be able to see why an answer can be trusted.

#### 33. Second strict review

> Verify that each earlier finding is really fixed, without relying on the fix report. Try fast inputs, long chats, edited quantities, keyboard-only use and reduced motion, then list everything that stops each rubric area from full marks.

**Required:** Fresh verdicts, a ranked bug list and the highest-impact changes.
**Why:** Fixes needed their own verification.

### Phase 4 · Polish, accessibility and performance

#### 34. Fix broken layouts on phones

> These phone screenshots show strange behaviour, and the page breaks when scrolling. Run polish passes across screen sizes and aspect ratios. Any broken interaction damages the visual cohesion we are building.

**Required:** Fixed mobile scrolling and layout, checked across screen sizes.
**Why:** The brief expects a good mobile experience, and users notice what breaks.

#### 35. Concierge layout sweep

> The message list must scroll inside its pane with the composer pinned, and comparison tables must scroll within their own wrapper. Check every chat state from 320 px to desktop, including landscape, dark mode and the on-screen keyboard.

**Required:** No page growth or sideways scroll, with automated overflow and tap-target checks.
**Why:** The chat is the core surface and had reproducible breakage at 360 px.

#### 36. Sweep every other page

> Check home, catalogue, reward detail, wallet, menus and dialogs from 320 to 2560 px, in both themes and with reduced motion. Scroll each page step by step and fix overflow, clipped text, gaps in pinned sections and small touch targets.

**Required:** A viewport-by-page pass table and fixes for each issue.
**Why:** Scroll effects can look right at one size and break at another.

#### 37. Recovery, policy ranking and relevance

> Keep the idempotency key beyond the dialog's lifetime, so reopening after a lost response cannot debit twice. Make a general return-policy question retrieve the general policy. When nothing matches the topic, say so and label alternatives instead of showing unrelated rewards.

**Required:** Safe recovery, better retrieval ranking and honest recommendations, with evals.
**Why:** Review found a double-debit path and misleading answers.

#### 38. Bind figures to their claims

> A reward's price currently passes as the user's balance. Classify figures as balance, price or shortfall claims, and bind price figures in prose to the named reward. Split the oversized orchestration and mock-model files into focused modules.

**Required:** Field-specific grounding tests and smaller server modules.
**Why:** A real number in the wrong place is still a false statement.

#### 39. Focus race and blocking time

> Route changes must not steal focus from a control the user has already reached. Reduce Total Blocking Time on the production catalogue, aiming for a worst-case Lighthouse mobile performance of at least 92 across three cold runs.

**Required:** A focus fix and more consistent performance.
**Why:** Keyboard users lost their place, and performance scores varied between runs.

#### 40. Calmer screens and mobile filters

> Make the catalogue, detail and wallet screens calmer while keeping the koi identity. On phones, move secondary filters into a sheet so a reward is visible above the fold, stop the seam splitting the headline, and fix awkward wallet wording.

**Required:** Less visual noise, a mobile filter sheet and clearer copy.
**Why:** A banking product should feel calm and show results first.

#### 41. Wire confirmation recovery into the UI

> Use the stored confirmation key when a redemption is reopened, keep the button available while the outcome is unknown, and test that a lost response still produces one debit. Label first-token and first-content timings accurately.

**Required:** Dialog-level recovery and honest latency labels.
**Why:** The protection only matters once the interface actually uses it.

### Phase 5 · Live-model hardening

#### 42. Understand follow-ups and Hindi budgets

> “Make it 2” must change the quantity, not set a two-point budget. Hindi amounts must set the budget, “no electronics” must exclude the category, and ordinary shopping requests must not be refused as off-topic.

**Required:** Correct constraint parsing, with eval cases for each phrasing.
**Why:** Natural follow-ups were being misread.

#### 43. Model reasons and injection handling

> Keep the model's own card reasons when they pass validation. Normalise input before guardrails, covering zero-width, full-width and leetspeak tricks, without refusing normal requests. Replace loose tool-name lists with one typed registry.

**Required:** Validated model output, harder guardrails and compile-time checks for new tools.
**Why:** The model should add value within checked limits, and adding tools should be safe.

#### 44. Prepare the provider adapters for live use

> Give the output limit headroom, add prompt caching and handle truncation and refusal. Test both adapters with mocked clients, allow any OpenAI-compatible endpoint with configurable timeouts, and report progress and a summary from the eval runner.

**Required:** Adapter fixes and tests, flexible configuration and clearer eval output.
**Why:** Live use exposes failure modes that a mock never does.

#### 45. Enforce rules whatever the model does

> The live eval shows failures where the model skipped tools. Refuse clear off-topic tasks before calling the model, save stated preferences on the server, never present out-of-stock items unlabelled, and fetch required facts for known intents.

**Required:** Server-side enforcement and a live rerun, with remaining failures documented.
**Why:** Business rules must not depend on a model choosing the right tool.

#### 46. Keep the evals honest

> Where an expectation depends on the mock's exact wording, check the behaviour instead, such as the part, figure or ID, and report the change. Never weaken a check just to pass. Save the live results with the command that produced them.

**Required:** Behaviour-based expectations and recorded live results.
**Why:** A pass rate is only useful if the checks still mean something.

### Phase 6 · Delivery

#### 47. Wrap up within scope

> The visuals are essentially done, with only a few changes left. Let us finish soon. This is a take-home assignment, so avoid detail work suited to a complex production system.

**Required:** Remaining fixes only, with no further expansion of scope.
**Why:** Over-engineering would add risk without helping the submission.

#### 48. Final strict review

> Grade the current version fairly against the brief's §12 rubric and check whether earlier findings are fixed. Run all quality checks and Lighthouse, and spot-check J1–J5, follow-up quantities, Hindi budgets and the phone layouts.

**Required:** A final assessment with remaining issues located in the code.
**Why:** To confirm the state of the work before packaging it.

#### 49. First demo recording

> Record a three to five minute demo covering J1–J5 and one failure handled well, with a readable caption for each step.

**Required:** A captioned demo video and key frames.
**Why:** The brief asks for a walkthrough of the journeys and a failure case.

#### 50. Close the last findings

> Catch paraphrased balance claims, start a fresh confirmation after a successful redemption, and hide the projected balance while recovering an earlier one. Make latency and cost figures agree across the documents, and offer comparison only when there are two items.

**Required:** Small, tested fixes for five remaining issues.
**Why:** These affected correctness and the consistency of reported numbers.

#### 51. Verify completion

> Make a checklist from the brief and verify completion item by item.

**Required:** An end-to-end completion checklist.
**Why:** To confirm each requirement from evidence rather than assume it was done.

#### 52. Evidence-linked checklist

> For every requirement, give its status and link the file, test or eval that proves it. Be strictly honest: mark partial items as partial, check that links resolve and list the steps I still need to do myself.

**Required:** A checklist document with verifiable evidence and outstanding human steps.
**Why:** A reviewer should be able to verify the claims quickly.

#### 53. Final demo video

> Remake the video as the final version: five minutes, showing real usage, with no lag and quiet music that suits the mood. It should be good enough to present to someone.

**Required:** A smooth, presentation-quality five-minute demo with background music.
**Why:** The video is a required deliverable and shows how the product behaves in use.

#### 54. Frame-accurate capture and original music

> Capture frame by frame instead of recording the screen in real time, with under 5% duplicate frames during motion. Add chapter captions and an original, locally generated instrumental, and check loudness and clipping.

**Required:** A smooth 1080p video with licence-free music and measured quality checks.
**Why:** The earlier recording stuttered.

#### 55. Package the project

> Give me a zip of the project and a prompt that will set it up again from scratch.

**Required:** A project archive with setup instructions.
**Why:** The project must be easy to hand over and run on another machine.

#### 56. Check the video and archive

> Check the finished video's format, duration, captions, smoothness and audio. Build the submission zip and confirm it contains no dependencies, environment files or API keys.

**Required:** A verified video and a clean submission archive.
**Why:** A broken file or leaked secret would undo the rest of the work.

#### 57. Finalise the submission documents

> Check the brief again, list what is left and every deliverable, share a plan before starting, complete the bonus section properly, and remove stray files and internal wording from the documents.

**Required:** A status report, a plan, complete deliverables and clean submission documents.
**Why:** Reviewers should receive a complete, clear package.
