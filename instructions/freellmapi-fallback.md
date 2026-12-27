# FreeLLMAPI fallback

Use FreeLLMAPI at `http://192.168.2.93:3001/v1` as a local routing fallback when Ollama is down, overloaded, or rate-limited.

Rules:
- Prefer Ollama first for normal local work.
- Switch to `freellmapi/auto` or another `freellmapi/*` model only when the local Ollama route is unhealthy or saturated.
- The router will not succeed until provider keys are configured in the FreeLLMAPI dashboard.
