# 19. Single-Engine Sequential Conversation Lifecycle

**Status**: accepted

We decided to keep a single `GemmaEngineService` `Engine` instance and explicitly release `InsightService`'s active `Conversation` (`releaseConversation()`) before `SearchTargetService.extractSearchTarget` creates an ephemeral `Conversation`.

## Context & Rationale

In `@litert-lm/core`, all `Conversation` instances created from the same `Engine` share a single WebGPU executor and `maxNumTokens: 4096` budget. When `InsightService.#conversation` remained open from a prior Ask and `SearchTargetService` created and deleted a second concurrent `Conversation` on the same `Engine`, subsequent `InsightService` turns produced garbled/meta JSON outputs.

## Considered Options

- **Two `Engine` instances (`'insights'` + `'target'`)**: Rejected because loading a second full copy of Gemma 4 weights doubles WebGPU VRAM usage and cold-start compilation time in the browser.
- **Allowing concurrent `Conversation`s on one `Engine`**: Rejected because the shared executor state is disturbed on Ask #2+ when a second `Conversation` runs while `#conversation` is still resident.

## Consequences

- **Single `Engine` Memory Footprint**: Keeps 1× WebGPU VRAM alongside `UniversalEmbedder` and `QueryGuardrailService`.
- **Clean Session Per Ask**: Deleting `#conversation` before `SearchTargetService` runs guarantees only one `Conversation` exists on the `Engine` at any time.
- **Per-Ask Re-Priming**: `InsightService` re-primes `#conversation` on every Ask instead of reusing the prior conversation across queries.
