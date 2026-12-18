# AI dish image generation plan

## Inputs (from approved recipe only)

Name, description, cuisine, service style, portion description, plating/finishing stages from `ai_prompt` JSON or instructions.

## Provider

Reuse `GEMINI_API_KEY`; image-capable model TBD with approval — separate from text recipe model.

## UX

- Explicit **Generate concept image** button; show badge “AI concept — not a photo of prepared dish”.
- User may replace with real upload after kitchen trial.

## Cost controls

Per-org monthly quota by plan (AI tier); rate limit; no CI spend (mock provider).

## Subscription alignment (proposal)

| Plan | Upload/camera | AI concept |
|------|---------------|------------|
| Starter | 1 image | — |
| Pro | Multiple + PDF | — |
| AI | Multiple | Yes |
| Enterprise | All | Yes + standards |