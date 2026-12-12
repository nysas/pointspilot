# PointsPilot

A rewards concierge for a bank cardholder. Browse a catalogue of 44 rewards, or ask the concierge what your points should turn into. It looks everything up with tools, answers with real reward cards, comparison tables and redemption proposals, and never spends a point until you confirm.

It runs without any API key: with no provider configured the server uses a scripted mock model that goes through the same tool loop, validation and streaming as a live one.

## Links

- **Live site (mock mode):** https://pointspilot-six.vercel.app, hosted on Vercel with the API as a Node.js function (`api/index.ts`, `vercel.json`)
- **Repository (private, access by invitation):** https://github.com/nysas/pointspilot
- **Demo video:** [v1.0 release asset](https://github.com/nysas/pointspilot/releases/download/v1.0/pointspilot-demo-final.mp4) (needs repository access)

## Setup

Node 22.22+, 24.15+ or 26+ (matches the locked Vite and jsdom requirements).

```sh
npm install
cp .env.example .env        # optional: add one provider key, or leave blank for mock mode
npm run dev                 # API on :8787, app on http://localhost:5173
```

Production build: `npm run build && npm start` serves the built app and the API from one process on `API_PORT`.

| Script                                | What it does                                                            |
| ------------------------------------- | ----------------------------------------------------------------------- |
| `npm run lint` / `typecheck` / `test` | ESLint (zero warnings), strict `tsc -b`, Vitest (client + server)       |
| `npm run eval`                        | Golden conversations against the configured model, or mock mode         |
| `npm run e2e`                         | Playwright: journeys, failure cases and layout guards, desktop + mobile |
| `npm run images`                      | Re-renders the reward illustrations to `public/images/*.webp`           |

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser · React 19 + TypeScript"]
    UI["Routes: Home · Catalogue · Reward · Concierge · Wallet · LLM call log"]
    Q["TanStack Query hooks<br/>(src/features/*)"]
    C["Chat reducer + SSE reader<br/>validates every event with Zod"]
    UI --> Q
    UI --> C
  end
  subgraph Server["Hono API · Node (src/server)"]
    R["REST: rewards · wallet · redemptions"]
    CH["POST /api/chat (SSE)<br/>rate limit · prompt · context budget"]
    T["Tools: searchCatalog · getRewardDetails · getWallet · proposeRedemption<br/>presentRewards · presentComparison · searchTerms · rememberPreference · findExpiryRescue"]
    V["Zod validation · typed claim check · deadline check · redaction"]
    S[("In-memory store<br/>seeded wallet + 44 rewards")]
    CH --> T --> S
    CH --> V
    R --> S
  end
  P["LLM provider adapter<br/>anthropic · openai · gemini · groq · ollama · mock"]
  Q -- "REST, JSON" --> R
  C -- "SSE: token · tool_call · tool_result · part · done · error" --> CH
  CH <-- "streamed tool calls" --> P
```

- **One contract.** `src/types` and `src/lib/schemas.ts` are shared by client and server. The server validates requests and tool inputs from the model. The browser validates every response and every stream event before rendering.
- **No fetch in components.** REST goes through `src/lib/api.ts` and TanStack Query hooks; the chat stream through `src/features/chat/streamChat.ts`.
- **State.** Server state lives in TanStack Query. Chat state is a pure reducer (`chatReducer.ts`), persisted to localStorage. No global store library: nothing needed one.
- **Routing.** React Router with every route lazy-loaded through its own `lazy`, and route loaders that start data queries alongside the code. Every route has an error screen; a failed chunk download offers Reload.
- **Why Vite, not Next.js.** The app is a client-rendered SPA behind a login in real life, and the API is a separate thin server that owns the key. Vite keeps the two cleanly apart and the dev loop fast; Next.js would add server rendering this product does not need.

## The concierge (LLM design)

- **Provider.** Behind a small adapter interface (`src/server/llm`). Pick one with `LLM_PROVIDER`; with no key, mock mode is automatic. Live adapters retry 429/5xx/timeouts with exponential backoff and jitter, up to three attempts, but only before any text or tool ran, so a retry never duplicates output.
- **Prompt.** `src/server/prompts/concierge.v4.md`, versioned (v2 and v3 are kept beside it for comparison); the version is logged with every request and shown in the dev panel. It is written as a short job description: who the user is, what the concierge may and may not do, when to call each tool, and how to refuse. Persona: a calm, specific bank concierge, not a salesperson. Refusals are one sentence plus what it _can_ do instead. Tool guidance tells it to look things up rather than recall them, and to present rewards only through the structured parts.
- **Tools.** `searchCatalog`, `getRewardDetails`, `getWallet`, `proposeRedemption` as in the brief; `presentRewards` and `presentComparison`, which are how the model emits the structured cards and tables; plus `searchTerms` (RAG, cites the policy title and revision), `rememberPreference` (memory) and `findExpiryRescue`, which computes in code the reward or pair that uses the expiring points most exactly. Tool inputs from the model are validated with the same Zod schemas as browser requests.
- **Grounding.** Rewards are rendered from catalogue data by ID, never from model text. The server rejects any reward ID the model did not get from a tool in the current request, and computes comparison facts and proposal maths itself. If the model wants to recommend something the tools did not return, the part is rejected, the model gets one correction attempt, and then the reply degrades to the valid parts already sent.
- **Facts in prose.** Free text is checked too. A points cost, rupee value or ₹-per-point figure next to a reward name becomes a typed claim (reward ID, field, value) and must match that reward's catalogue record; a figure that belongs to a different reward, or to nothing the tools returned, is replaced with "[unverified figure]" before it streams. Unknown reward names are neutralised. Counts go to the call log.
- **Deadlines.** "By Friday", "this week", "within 3 working days" (and Hindi) are parsed in IST; searches filter by delivery days, and the server rejects any pick that would miss the stated deadline. Cards show the active budget, deadline and preference as chips.
- **Structured output.** Reward cards, comparisons and proposals are emitted as typed parts, validated, retried once, then dropped gracefully.
- **Guardrails.** Off-topic requests get a polite refusal. Prompt injection is matched by kind (rule override, role-play, points credit, prompt or key disclosure, in English and Hindi), not by exact wording, and refused before the provider is called. No tool can change a balance anyway. Card numbers (Luhn-checked), emails, phones and credentials are redacted from inputs, streamed output, logs, and from the chat history and drafts the browser stores.
- **Context and token budget.** About 2,100 estimated tokens for instructions, tool schemas and current state; 3,000 for history; 1,024 for output per reply (Anthropic gets a 4,096-token turn budget, because it includes thinking and tool arguments). The browser sends at most 40 messages and 240 KiB, dropping the oldest complete exchanges first, so a long chat never fails. On the server the newest turns are kept verbatim; older ones collapse into a short summary that preserves the order of earlier reward cards, so "compare the first two" still works after they scroll out. Only the first name, balance and expiring points are injected; the catalogue is never put in the prompt.
- **Expiry rule.** The 30-day expiry reminder is added once per conversation, when it is useful.
- **Cost and latency.** Time to first token, time to the first rich part, total time and tokens (marked measured or estimated) are recorded for every reply and shown in the concierge side panel (dev) and on the LLM call log page (`/observability`).

### Cost per 1,000 conversations

Uses a measured three-turn shopping conversation, with 23,438 input tokens and 304 output tokens, before caching.

| Model            | Input / 1M | Output / 1M | Per 1,000 conversations |
| ---------------- | ---------: | ----------: | ----------------------: |
| Claude Opus 5.5  |      $4.00 |      $20.00 |                  $99.83 |
| Claude Haiku 5.5 |      $0.10 |       $0.50 |                   $2.50 |

In production I would run Haiku 5.5, once it passes the same evals: most turns are constrained tool selection plus a short explanation, and the server verifies every number. Opus 5.5 stays as the development default and the baseline for ambiguous requests. Prompt caching of the stable system prompt and tool schemas would cut input cost further.

## Evals

`evals/concierge.cases.json` holds 70 golden conversations; `npm run eval` runs them against the configured model (or mock mode) and prints pass/fail. They cover everything the brief asks for: a budget-constrained runner request, a balance that cannot cover the ask, hallucination bait ("redeem the Tesla Model 3"), prompt injection, off-topic requests, "compare the first two", Hindi, the return policy (RAG), expiry mentioned once, remembered preferences, reward-page context, out-of-stock, quantities, a secret pasted into history, delivery deadlines ("by Friday" at the IST day boundary), the expiry rescue, five reworded injection attempts and three more off-topic tasks. Further cases cover quantity follow-ups ("make it 2"), Hindi budgets, preference negation ("no electronics"), obfuscated injections (leetspeak, spaced letters, zero-width characters), generic and category policy questions, topic relevance and normal shopping phrasings that must not be refused. Many cases were written after the mock model, so they test behaviour rather than phrases it was tuned on.

| Mode                                                                                 | Result                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mock (`MOCK_LLM=true`)                                                               | **70 / 70 pass**                                                                                                                                                                                                      |
| Live: `gpt-6-luna` (a small, cheap model) through a local OpenAI-compatible endpoint | **70 / 70 pass**, all 84 turns; median 1.7755 s to first content.                                                                                                                                                     |
| Live, before server-side enforcement                                                 | 57 / 70. Every failure was a rule that depended on the model choosing a tool; those rules now run in server code (off-topic gate, stock validation, preference extraction, prefetched facts with a verified fallback) |
| Live: local `qwen3:4b` on a laptop GPU                                               | Mostly timeouts on shared hardware (17 / 48 on a smaller 48-case set); not a fair test of the design                                                                                                                  |

## Quality evidence

| Check                                           | Result                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lint, typecheck, format                         | Zero warnings, strict TypeScript, Prettier clean                                                                                                                                                                                                                                                                                            |
| Unit and component tests (Vitest)               | 226 passing: voice input, chat reducer, SSE parser, stream client, redemption dialog and recovery, filters, receipts, history bounding, storage masking, server API, tools, claim grounding, delivery parsing, guardrails, retries, provider adapters (mocked SDKs)                                                                         |
| End-to-end (Playwright)                         | 48 passing at 1280 px and on a Pixel 7: voice input and the observability page, an axe WCAG A/AA audit (light and dark, zero violations), J1–J5 (filters driven back to back), six failure cases, a two-item receipt surviving later redemptions, no sideways scroll on any page at 320–1440 px, and a concierge that stays one screen tall |
| Lighthouse mobile, `/catalog`, production build | Performance 90–97 across runs, Accessibility 100 (11 December 2026)                                                                                                                                                                                                                                                                         |
| Secret scan of the full git history             | No keys; `.env` never committed                                                                                                                                                                                                                                                                                                             |

## Product and UX

The visual language is "Koi Mosaic": a koi pond drawn in square tiles. Rewards are koi; points are tiles. It is used to make points legible, not just to decorate.

- **Home:** a before/after seam: drag it to see the balance as a statement, then as what it covers. The expiring points erode tile by tile as you scroll; a slider lights up the wall of rewards your balance reaches.
- **Catalogue:** URL-synced filters (search, category, points range on a tile track with preset chips and exact From/To boxes, "within my balance", "arrives by", sort), ruled reward tiles with a coverage meter, skeletons, empty and error states. An empty range suggests the nearest band that has results. `/` focuses search.
- **Concierge:** streamed replies with a typing indicator, Stop (partial reply kept), Retry, Copy, Regenerate, auto-scroll that stops when you scroll up, suggested prompts that adapt to the balance, voice input, a context chip when opened from a reward, remembered preferences, and a dev-only steps view of every tool call.
- **Redemption:** the AI proposes; a modal shows the reward, quantity, points to debit and the balance after; you press and hold (or press Enter) to confirm. Each confirmation carries an idempotency key, so a retried request never debits twice. The new balance appears everywhere at once, and the chat keeps an immutable receipt with what that redemption was worth per point.
- **Expiring points:** "Use my 6,000 expiring points" asks the concierge for the closest exact use, computed by code; the wallet countdown turns urgent in the last week.
- **Menu and shortcuts:** nine menu styles, picked from inside the menu and remembered. `?` lists keyboard shortcuts; `g` then `c`/`w`/`a`/`h` moves between pages.
- **Accessibility:** keyboard paths everywhere, visible focus, an `aria-live` region for streamed replies, error boundary around the chat, reduced-motion versions of every animation, dark mode that follows the system.

## Bonus items

The brief says to pick at most two. All five are built; **please score Retrieval over T&C and Playwright + CI.** The rest are there if useful:

- Retrieval over reward terms (embeddings + cosine search, local embedder by default) — scored
- Playwright end-to-end tests and GitHub Actions CI (`.github/workflows/ci.yml`) — scored
- Voice input (Web Speech API)
- In-session memory of stated preferences
- Observability page: recent LLM calls with prompt version, tokens, latency and tool calls (`/observability`)

## Trade-offs and what I cut

- **Private repository, mock-mode deployment.** The repository stays private during hiring; the live site on Vercel runs the scripted mock model, so it needs no key. `npm run build && npm start` with `NODE_ENV=production` still serves everything from one process. On Vercel the wallet lives in function memory and can reset to the seeded balance when the function goes idle.
- **In-memory state.** Wallet, history, rate limits and call logs reset on restart, as the brief allows. Real use needs authentication, transactional storage and a shared rate limiter.
- **Pattern-based redaction.** Good enough for a demo; a bank would put a reviewed DLP service in front.
- **Live evals on one model.** The live run used a small, cheap model through a local OpenAI-compatible endpoint. Rules that matter (stock, budget, deadline, confirmation, injection, off-topic) are enforced in server code, so they do not depend on the model; free-text quality on larger models is untested.

## With one more week

1. Run the evals against Claude Haiku 5.5 and Opus 5.5, and add an LLM-judged rubric for free-text quality.
2. Prompt caching and Haiku as the production default, with measured cost and latency.
3. IndexedDB chat history with multiple saved conversations.
4. Visual regression tests for the mosaic components.

## Known issues

- Voice input depends on the browser's Web Speech API (Chrome and Edge; not Firefox).
- The menu styles that move the whole page are heavier on very low-end phones; reduced-motion mode replaces them with fades.

## Credits

React, React Router, TanStack Query, Zod, Hono, GSAP, Lenis, Motion, react-markdown with rehype-sanitize, Vitest, Testing Library, Playwright. Reward illustrations are generated by the app's own mosaic renderer. AI assistance is disclosed in [`AI_USAGE.md`](AI_USAGE.md).
