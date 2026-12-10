# Rodi local model runbook

## Verified local environment (December 8, 2026)
Intel Mac x86_64, 16 GiB RAM, Node v22.23.1. Existing Ollama CLI 0.40.21.
Existing model `llama3.2:latest`: 3.2B, Q4_K_M. No model download was needed.
Created `rodi-local:latest` from `models/rodi-local.Modelfile` using existing weight layers.
Both base and Rodi profile returned the exact smoke tokens requested through `/v1/chat/completions`.
Native CRM registry tested in an isolated temporary database; no production credentials or database edits.
A base-model native provider deep check found the model and used `ping` in 38,116 ms. This is a connectivity proof, not a quality benchmark or production latency guarantee.

## What you control
`models/rodi-local.Modelfile`: base model, system prompt, temperature, context window and output-token cap.
Rebuild after editing: `ollama create rodi-local -f models/rodi-local.Modelfile`.
This edits runtime settings/prompt, NOT numerical model weights. Model license stays the publisher's license. Fine-tuning is a separate project.

## Start (local-only)
`OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NO_CLOUD=1 OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 OLLAMA_MAX_QUEUE=4 ollama serve`

The current runtime was started with these limits. No unauthenticated public listener/tunnel was created.
A dedicated LaunchAgent was prepared at `~/Library/LaunchAgents/com.rodi.ollama.plist`, but this session's gateway blocked launchctl bootstrap. It is NOT loaded or verified for login persistence. Do not claim auto-start works. For authorized installation run from a separate local shell, then verify using `launchctl print gui/$(id -u)/com.rodi.ollama` and `lsof -nP -iTCP:11434 -sTCP:LISTEN`. Avoid duplicate servers on the port.

## CRM connection (pending authenticated sign-in)
Use Settings -> AI providers/connections. Provider Ollama; label Rodi Local; URL `http://127.0.0.1:11434/v1`; authentication none; text capability only; model `rodi-local:latest`; admin allows local/private network. Click Test, then Save. Do not mark embeddings/vision/media supported merely because the provider supports them: this profile was only tested for text/tools.
For quick text/summary routing, select Rodi Local explicitly and leave model fallbacks empty. Do not switch every workload automatically: the installed small model is not qualified for app generation/security review. Existing paid routes/keys are NOT removed by this change.
The managed browser was signed out; no saved login; secure login prompt declined. Safari is signed in but its Apple Events JS bridge is disabled; native computer-use backend was unavailable. No attempt to bypass platform authentication or write provider rows directly was made.

## Remote app warning
A hosted VPS's localhost is the VPS, NOT this Mac. The desktop Leadmaxxing shortcut currently opens the hosted app, whereas this checkout runs at `http://127.0.0.1:4700`. Do not point the VPS at this loopback URL. Remote inference needs a separate authenticated private-network design. Do not expose port 11434 publicly.

## Reproduce
`RODI_OLLAMA_LIVE=1 npx vitest run tests/rodi-local.test.ts --maxWorkers=1`
This creates/discards a test database and configures the real local provider only in that test instance. It does not activate Ollama in the live CRM.

## Source references checked
Official docs retrieved December 8, 2026:
- https://docs.ollama.com/faq.md (local bind, OLLAMA_NO_CLOUD and runtime queue settings)
- https://docs.ollama.com/api/openai-compatibility.md (chat completions, model list, Modelfile context setting)
No promise of zero total AI/hosting costs: no per-token fee for this local inference, but hardware, power, availability and other services still matter.
