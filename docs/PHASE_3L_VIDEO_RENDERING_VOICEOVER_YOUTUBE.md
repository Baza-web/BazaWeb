# Phase 3L — AI Autonomous Video Rendering, FFmpeg Production Worker, Voiceover & YouTube Publishing Integration

## Implemented
- Adds YouTube to the per-brand `ConnectedPlatform` enum and channel registry.
- Adds owner/integration-manager gated Google OAuth connection start and callback:
  - `/api/youtube/connect?brandId=...`
  - `/api/youtube/callback`
- OAuth uses signed short-lived state, YouTube upload/read scopes, per-brand channel discovery, encrypted access/refresh token storage and refresh-token renewal.
- Adds `src/lib/youtube.ts` for token refresh and YouTube resumable upload.
- Adds AI voiceover script generation (English and Sinhala) and YouTube SEO title, description and tag generation at video-project creation.
- Adds optional ElevenLabs multilingual TTS in the FFmpeg worker.
- Adds authenticated FFmpeg render worker `/api/cron/render-videos`.
- Worker renders approved campaign image assets into MP4 outputs for 9:16 vertical Shorts/Reels, 16:9 YouTube landscape, 1:1 square and 4:5 portrait.
- Saves MP4 variants and an SRT subtitle sidecar using existing Blob/VPS storage.
- Adds manager retry for failed render jobs.
- Adds authenticated YouTube upload worker `/api/cron/upload-youtube-private`.
- Uploads the landscape YouTube master and vertical Shorts export as separate private drafts with generated title, description and tags using YouTube resumable upload, always `privacyStatus=private`.
- Attempts to set an approved 16:9 visual as the YouTube thumbnail and upload generated SRT captions for both drafts when the relevant Google API scopes and media are available.
- Adds Channels UI YouTube OAuth card and video workspace render status, variant links, SEO metadata and YouTube Studio private-draft review link.
- Adds deployment guide for OAuth, secrets and worker scheduling.

## Required configuration
- `YOUTUBE_CLIENT_ID` (or existing `GOOGLE_CLIENT_ID`), `GOOGLE_CLIENT_SECRET`, `YOUTUBE_REDIRECT_URI`.
- Enable YouTube Data API v3 and register the exact OAuth redirect URI.
- Optional voiceover: `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL_ID`.
- Existing `AUTH_SECRET`, `CRON_TOKEN`, `BLOB_READ_WRITE_TOKEN` (or persistent VPS uploads storage).
- Production Docker runner already installs FFmpeg.

## Worker operation
Schedule `/api/cron/render-videos?token=CRON_TOKEN` and `/api/cron/upload-youtube-private?token=CRON_TOKEN` on the self-hosted Node Docker runtime. Each worker claims one project per invocation. Rendering requires at least one approved image asset. Upload worker processes rendered YouTube projects only.

## Important limitations / safeguards
- YouTube upload is private-only. There is no automated public publishing, scheduling, or public visibility change. A human reviews and publishes through YouTube Studio.
- Thumbnail and caption upload are best-effort; provider processing, permissions, or file-size constraints can prevent these extras without cancelling the private video draft.
- YouTube OAuth must be configured and the Google account must have a channel. Google OAuth consent verification/test-user restrictions may apply.
- FFmpeg makes image-led slideshow videos with a gentle editorial treatment; it does not synthesize realistic product footage or generate bespoke scene video. Human product-image accuracy review remains mandatory.
- Voiceover requires ElevenLabs configuration and a compatible voice. Without it, videos render silently and status reports voiceover as not configured.
- SRT is generated as a sidecar subtitle file; captions are not burned into MP4 in this phase.
- Shorts vertical MP4 is exported and uploaded as a separate private YouTube draft. Public Shorts release remains manual.
- Music is not automatically added. Only licensed or original audio should be used.
- No public upload, real OAuth connection, render or YouTube upload was executed during this code build.

## Verification
- Files and schemas were re-fetched after writes. Prisma validation/generation, TypeScript, lint, build, tests, FFmpeg runtime, RBAC/tenant-isolation tests and staging verification have not been run.
- Apply migration `20261228400000_youtube_oauth_video_render_delivery`, regenerate Prisma Client and rebuild the production image before enabling workers.
