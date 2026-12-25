# Embedding Cache, Web Worker, and Multi-Target Retrieval

Feature spec and manual verification checklist for `.scratch/embedding-cache-and-multi-target/issues/`.

## Scope

1. Extract `ManagedModelSession<T>` for shared MediaPipe session lifecycle (`01`).
2. Multi-target **Search Target** extraction and union retrieval (`02`).
3. Separate `embeddings` IndexedDB table (`expenseId` 1-to-many FK, SHA-256 `textHash`, `Int8Array` quantization, `AI_MODEL_VERSIONS`) (`03`).
4. Long-lived Angular module Web Worker with session-scoped main-thread fallback (`04`).
5. Post-save idle background embedding (`requestIdleCallback` / `200ms` timeout), `ToastService` notification, and existing-record backfill (`05`).

## Manual Gemma 4 Prompt Regression Check (Golden Query Set)

Because `search-target.service.spec.ts` mocks `GemmaEngineService`, run these fixed queries in the running app (`npm start` → **History & Insights**) after editing `TARGET_EXTRACTION_PROMPT` and verify `console.log('search target', query, searchTarget)` in Chrome DevTools:

- **Single-target (must stay 1 item, no over-splitting):**
  - `"How much did I spend on coffee last week?"` → `["coffee"]`
  - `"Find Bus ride expenses and find the costs, high costs, low costs, and frequencies."` → `["Bus ride"]`
  - `"Show all airport expenses and calculate the total."` → `["airport"]`
  - `"Starbucks coffee this month"` → `["Starbucks coffee"]`
  - `"Medical PET CT scan"` → `["Medical PET CT scan"]`
- **Broad / aggregation (must stay `null`):**
  - `"What was my highest expense?"` → `null`
  - `"Summarize my monthly spending."` → `null`
  - `"Compare my categories this month."` → `null`
- **Multi-target (must split only at real conjunctions):**
  - `"coffee and bus last month"` → `["coffee", "bus"]`
  - `"groceries or dining this week"` → `["groceries", "dining"]`
  - `"Starbucks and McDonald's"` → `["Starbucks", "McDonald's"]`
