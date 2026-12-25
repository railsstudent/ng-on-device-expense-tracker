# 20. Web Worker Embedding and IndexedDB Vector Cache

**Status**: accepted

We decided to offload `UniversalEmbedder` inference to a long-lived Angular module Web Worker with a session-scoped main-thread fallback, and to persist quantized `Int8Array` merchant window vectors in a dedicated `embeddings` IndexedDB table keyed by `expenseId`, `modelId`, `modelVersion`, and SHA-256 `textHash`.

## Context & Rationale

Running the 270M EmbeddingGemma model on the main thread alongside Gemma 4 causes UI jank on cold initialization and risks exceeding per-tab memory limits on mobile devices. At the same time, re-embedding unchanged `merchantName` windows on every **Query** wastes compute and battery.

## Considered Options

- **Main-thread-only `UniversalEmbedder` with in-memory `Map` cache**: Rejected because cold WASM/WebGPU initialization stalls main-thread interaction and cached vectors are lost on every page reload.
- **Adding an `embedding` column directly to the `expenses` table**: Rejected because one **Expense** splits into multiple 3-word merchant windows, loading vectors during `selectByDateRange` bloats **Loaded Ledger** queries, and `modelVersion` upgrades would require mutating `expenses` rows.
- **Content-addressed-only `embeddings` table without `expenseId` foreign key**: Rejected in favor of a 1-to-many `expenseId` foreign key so **Expense** delete and `merchantName` update cleanup can run atomically via `where('expenseId').equals(id).delete()`, while still reusing existing `{ vector, scale, dim }` rows via `[modelId+modelVersion+textHash]` lookup to avoid redundant model inference.
- **Per-query Web Worker creation**: Rejected because reloading and compiling the 270M WASM/WebGPU model per **Query** adds multi-second latency.

## Consequences

- **Non-blocking Save Path**: New and updated **Expense** records are persisted immediately; post-save embedding is scheduled via `requestIdleCallback` (or a `200ms` timeout fallback) in the Web Worker and notifies the user via a toast when ready. Queries do not block if a recently saved **Expense** has not finished embedding yet.
- **Graceful Worker Fallback**: If module worker startup or WASM compilation fails (e.g., older Safari), `ExpenseEmbeddingService` falls back to the main-thread `ManagedModelSession<UniversalEmbedder>` for the remainder of the session rather than retrying a broken worker.
- **4× Storage Reduction & Version Safety**: Storing `Int8Array` vectors with `scale` and `dim` reduces IndexedDB footprint by ~75%, and including `AI_MODEL_VERSIONS` prevents mixing incompatible vectors across model updates.
- **Memory Conservation**: Both the Web Worker and main-thread fallback session terminate/close on `DestroyRef.onDestroy` to avoid holding the 270M embedder resident unnecessarily.
