# 02: Signal Form `validateAsync` Guardrail Validation in Chat UI

**What to build:** Integrate `QueryGuardrailService` into `HistoryInsightsChatComponent` using Angular Signal Forms `validateAsync` (including `< 3` character `minLength` validation inside `validateAsync`), disable submission while validating or invalid, and display tailored `.chat-guardrail` error messages for `minLength`, `off_topic`, and `toxic` prompts.

**Blocked by:** 01: `QueryGuardrailService` with MediaPipe `DecisionMaker`.

**Status:** ready-for-agent

## Implementation Details for Engineers

1. **Signal Form `validateAsync` (with `minLength` inside `validateAsync`):**
   - Keep `debounce(s.query, 300)` on `s.query` in `HistoryInsightsChatComponent`.
   - Configure `validateAsync(s.query, { ... })`:
     - `params`: return `undefined` when `value().trim().length === 0` (so empty input does not trigger validation); otherwise return `value().trim()`.
     - `factory`: construct a `resource({ params, loader: async ({ params: query }) => ... })` that:
       - Short-circuits **without calling `DecisionMaker`** when `query.length < 3`, returning `{ kind: 'minLength' }` (or `'too_short'`).
       - Otherwise calls `await this.#guardrailService.evaluateQuery(query)` and returns `{ kind: verdict }`.
     - `onSuccess`: map `'relevant'` to `null`; map `'too_short'` (`minLength`), `'off_topic'`, and `'toxic'` to distinct validation errors with tailored `kind` and `message`.
     - `onError`: handle unexpected errors safely (e.g., fallback or generic guardrail error).
2. **Submit & Guardrail Banner UI:**
   - Replace the old synchronous `isQueryUnsafe` `computed()` calling `isQuerySafeAndRelevant` with form-driven signals from `this.chatForm.query()`:
     - Disable submit when `!this.trimmedQuery() || this.chatForm.query().pending() || this.chatForm.query().invalid() || this.isChatDisabled() || this.status() === 'thinking'`.
   - In the template, show `.chat-guardrail` when `chatForm.query().invalid()` (and non-empty), rendering the validation error's `message` (tailored for `minLength`, `off_topic`, or `toxic`).

## Acceptance Criteria

- [ ] `HistoryInsightsChatComponent` uses `validateAsync` on `s.query` and performs the `< 3` trimmed-character `minLength` check inside `validateAsync` without calling `DecisionMaker`.
- [ ] Submit button is disabled while `chatForm.query().pending()` or `chatForm.query().invalid()`.
- [ ] `.chat-guardrail` displays distinct messages for `minLength`, `off_topic`, and `toxic` rejections.
- [ ] Unit tests for `HistoryInsightsChatComponent` verify `< 3` char short-circuiting, `'relevant'` / `'off_topic'` / `'toxic'` async validation, pending state, and error messages.
- [ ] `npm run lint`, `npm run test:once`, and `npm run build` pass.

## Comments
