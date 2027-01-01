# 05: Embedding Database Schema, Quantization, and `DatabaseService` Repository

**What to build:** Add the separate `embeddings` IndexedDB table in `AppDatabase` (`version(3)`) with a 1-to-many `expenseId` foreign key, `AI_MODEL_VERSIONS`, SHA-256 window hashing, `Int8Array` quantization helpers, and atomic `DatabaseService` read/write/cleanup methods.

**Blocked by:** None (can be developed independently, sequenced after `04`).

**Status:** in-progress

## Implementation Details for Engineers

1. **Follow TDD (Red-Green-Refactor):**
   - Write unit tests **first** (red) for quantization round-trip accuracy, SHA-256 hashing determinism, and `DatabaseService` embedding CRUD + cascade delete/update behavior before implementing.

2. **Model Version Constant (`src/app/core/ai/ai-model.const.ts`):**
   - Add `AI_MODEL_VERSIONS: Record<AiModelId, string>` (e.g., `[AI_MODEL_IDS.EXPENSE_EMBEDDER]: 'embeddinggemma-2-text-270m-v1'`), exported from `src/app/core/ai/index.ts`.
   - Bumping this constant invalidates old cached vectors automatically without mixing incompatible embeddings.

3. **Shared Interface (`src/app/shared/interfaces/expense-embedding-record.interface.ts`):**
   - Define `ExpenseEmbeddingRecord` per `AGENTS.md` (in `src/app/shared/interfaces/`, never inline):
     ```ts
     export interface ExpenseEmbeddingRecord {
       id?: number;
       expenseId: number;
       modelId: AiModelId;
       modelVersion: string;
       textHash: string;
       vector: Int8Array;
       scale: number;
       dim: number;
       createdAt: number;
     }
     ```

4. **Pure Helpers (`src/app/core/embedding/embedding-cache.utils.ts`):**

   > **Why manual `Int8` quantization instead of `Embedding.quantizedEmbedding`?**
   > Although `@mediapipe/tasks-retrieval`'s shared `Embedding` interface declares a `quantizedEmbedding?: Uint8Array` field (inherited from MediaPipe's 2022 Tasks API), `UniversalEmbedderOptions` exposes **no `quantize` option**. Its underlying WASM method (`universalEmbedder_embedText`) always returns a `Float32Array`, so `embedText()` only populates `embedding.floatEmbedding`. Compressing that `floatEmbedding` into `{ vector: Int8Array, scale, dim }` gives us ~4× smaller IndexedDB storage while keeping a `scale` factor to reconstruct the float vector cleanly for cosine similarity.
   - `hashWindowText(text: string): Promise<string>`:
     - Compute **SHA-256** using `crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))` and return lowercase 64-char hex string.
   - `quantizeVector(floatVector: Float32Array | number[]): { vector: Int8Array; scale: number; dim: number }`:
     - Find `maxAbs = max(|v[i]|)`. If `maxAbs === 0`, return `scale = 1` and zeroed `Int8Array`.
     - Otherwise `scale = maxAbs / 127` and `vector[i] = Math.round(v[i] / scale)` clamped to `[-127, 127]`.
   - `dequantizeVector(vector: Int8Array, scale: number): Float32Array`:
     - Reconstruct `out[i] = vector[i] * scale`.

   ```ts
   export interface QuantizedVector {
     vector: Int8Array;
     scale: number;
     dim: number;
   }

   export async function hashWindowText(text: string): Promise<string> {
     const encoded = new TextEncoder().encode(text);
     const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
     const hashBytes = new Uint8Array(hashBuffer);
     return Array.from(hashBytes, (b) => b.toString(16).padStart(2, '0')).join('');
   }

   export function quantizeVector(floatVector: Float32Array | number[]): QuantizedVector {
     const dim = floatVector.length;
     const vector = new Int8Array(dim);

     let maxAbs = 0;
     for (let i = 0; i < dim; i++) {
       const abs = Math.abs(floatVector[i]);
       if (abs > maxAbs) {
         maxAbs = abs;
       }
     }

     if (maxAbs === 0) {
       return { vector, scale: 1, dim };
     }

     const scale = maxAbs / 127;
     for (let i = 0; i < dim; i++) {
       const quantized = Math.round(floatVector[i] / scale);
       vector[i] = Math.max(-127, Math.min(127, quantized));
     }

     return { vector, scale, dim };
   }

   export function dequantizeVector(vector: Int8Array, scale: number): Float32Array {
     const out = new Float32Array(vector.length);
     for (let i = 0; i < vector.length; i++) {
       out[i] = vector[i] * scale;
     }
     return out;
   }
   ```

5. **Dexie Schema (`src/app/core/db/app-database.ts`):**
   - Declare `public embeddings!: Table<ExpenseEmbeddingRecord, number>;`
   - Keep `version(2)` and add `version(3)`:
     ```ts
     this.version(3).stores({
       expenses: '++id, merchantName, transactionDate, category',
       embeddings: '++id, expenseId, [modelId+modelVersion+textHash], [expenseId+modelId+modelVersion]',
     });
     ```
   - Why each index exists:
     - `expenseId`: fast delete/update cleanup (`where('expenseId').equals(id).delete()`).
     - `[expenseId+modelId+modelVersion]`: non-unique compound index to fetch all cached window vectors for a given **Expense** and active model version during search.
     - `[modelId+modelVersion+textHash]`: cross-expense lookup to reuse an already-computed `{ vector, scale, dim }` from another **Expense** with the same merchant window without re-running the 270M embedder.

6. **`DatabaseService` (`src/app/core/db/database.service.ts`):**
   - Update `delete(id: number)` to run in `db.transaction('rw', db.expenses, db.embeddings, ...)` and delete both `db.expenses.delete(id)` and `db.embeddings.where('expenseId').equals(id).delete()`.
   - Update `update(id: number, expense: Partial<ExtractedExpense>)` so that if `'merchantName' in expense`, it runs in a `rw` transaction and clears `db.embeddings.where('expenseId').equals(id).delete()` alongside `db.expenses.update(id, expense)`.
   - Add embedding repository methods:
     - `getExpenseEmbeddings(expenseId: number, modelId: AiModelId, modelVersion: string): Promise<ExpenseEmbeddingRecord[]>`
     - `findEmbeddingByHash(modelId: AiModelId, modelVersion: string, textHash: string): Promise<ExpenseEmbeddingRecord | undefined>`
     - `saveExpenseEmbeddings(records: Omit<ExpenseEmbeddingRecord, 'id'>[]): Promise<void>` (using `db.embeddings.bulkAdd(records)`).

## TDD Test Cases to Write First

- `embedding-cache.utils.spec.ts`:
  - `hashWindowText` produces deterministic 64-char hex SHA-256 hashes and differs for different window strings.
  - `quantizeVector` / `dequantizeVector` handles zero vectors and preserves direction/cosine similarity within expected `Int8` quantization tolerance (> 0.999 cosine with original).
- `database.service.spec.ts`:
  - `delete(id)` removes both the **Expense** and all `embeddings` rows with `expenseId === id`.
  - `update(id, { merchantName: 'New Merchant' })` deletes old `embeddings` rows for `id`; `update(id, { amount: 12 })` preserves them.
  - `saveExpenseEmbeddings`, `getExpenseEmbeddings`, and `findEmbeddingByHash` read/write `Int8Array` records accurately.

## Acceptance Criteria

- [ ] `AI_MODEL_VERSIONS` is defined in `src/app/core/ai/ai-model.const.ts` and exported.
- [ ] `ExpenseEmbeddingRecord` exists in `src/app/shared/interfaces/expense-embedding-record.interface.ts`.
- [ ] `AppDatabase` is at `version(3)` with the `embeddings` table and all 3 specified indexes.
- [ ] `DatabaseService.delete` and `DatabaseService.update` (when `merchantName` changes) atomically delete referenced `embeddings` rows.
- [ ] `embedding-cache.utils.spec.ts` and `database.service.spec.ts` pass and lint clean.

## Comments
