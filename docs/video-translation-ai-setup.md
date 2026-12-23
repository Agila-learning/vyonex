# VYONEX – AI Multilingual Video Translation & Audio Dubbing Guide (Phase 6B)

## 1. Provider Architecture & Credentials

VYONEX abstracts speech recognition, spoken language detection, text translation, neural text-to-speech, and audio extraction behind swappable provider interfaces (`apps/backend/src/modules/videoTranslations/providers/providerInterfaces.ts`):

- **Default AI Providers (`OPENAI`)**: Uses the official `openai` SDK:
  - `whisper-1` (`response_format: 'verbose_json'`, `timestamp_granularities: ['segment']`) for speech transcription and language confidence detection.
  - `gpt-4o-mini` (JSON segment mode) for contextual business/technical translation directly from the original transcript.
  - `gpt-4o-mini-tts` for optional synthetic dubbed audio segments.
- **Audio Processing (`FFMPEG`)**: Uses `ffmpeg-static` (or custom `FFMPEG_PATH`) via isolated child-process streams over per-job temporary directories that are always deleted in `finally`. Extracts 16 kHz mono MP3 audio without altering the original uploaded video and assembles timed dubbed segments with `adelay` + `amix`.
- **Fallback / Testing**: If `OPENAI_API_KEY` is omitted, live translation jobs fail explicitly with `503 AI_PROVIDER_NOT_CONFIGURED`—VYONEX never substitutes mock data in production. Deterministic mock providers are strictly injected in automated integration tests.

## 2. Environment Variables (`apps/backend/.env`)

```env
TRANSLATION_ENABLED=true
TRANSLATION_PROVIDER=OPENAI
TRANSCRIPTION_PROVIDER=OPENAI
TTS_PROVIDER=OPENAI
TRANSLATION_WORKER_CONCURRENCY=2
OPENAI_API_KEY=sk-...
# Optional alternative / custom binary
# GOOGLE_CLOUD_PROJECT_ID=
# GOOGLE_APPLICATION_CREDENTIALS=
# FFMPEG_PATH=
```

Never expose AI API keys to mobile or web frontends.

## 3. Supported Languages (11 Initial Business Languages)

| Code | Language | Native Script | RTL | STT & Translation | Dubbing TTS Configurable |
|---|---|---|---|---|---|
| `EN` | English | English | No | Supported | Enabled (`alloy`) |
| `TA` | Tamil | தமிழ் | No | Supported | Configurable |
| `HI` | Hindi | हिन्दी | No | Supported | Configurable |
| `TE` | Telugu | తెలుగు | No | Supported | Configurable |
| `KN` | Kannada | ಕನ್ನಡ | No | Supported | Configurable |
| `ML` | Malayalam | മലയാളം | No | Supported | Configurable |
| `MR` | Marathi | मराठी | No | Supported | Configurable |
| `UR` | Urdu | اردو | **Yes** | Supported | Configurable |
| `BN` | Bengali | বাংলা | No | Supported | Configurable |
| `GU` | Gujarati | ગુજરાતી | No | Supported | Disabled by default (Subtitles preserved) |
| `PA` | Punjabi | ਪੰਜਾਬੀ | No | Supported | Disabled by default (Subtitles preserved) |

Urdu subtitles embed `\u202B...\u202C` directional markers and RTL metadata so viewers render right-to-left cleanly across mobile & web players. Super Admin can toggle individual language availability and TTS dubbing support at runtime without code deploys.

## 4. Background Queue & Scaling Guidance

- Jobs persist in `videoTranslationJobs` with atomic partial unique deduplication `(videoId, dedupSignature)` so duplicate active jobs are prevented.
- Retryable provider timeouts (`504`) and rate limits (`429`) re-queue with exponential backoff up to `maxAttempts = 3` before dead-lettering (`FAILED`).
- On server startup, `recoverStaleTranslationJobs()` releases interrupted active locks back to `QUEUED`.
- **When to deploy a dedicated worker process**: Once concurrent uploads exceed single-node CPU limits for FFmpeg audio extraction (~>5 simultaneous jobs), split `processNextQueuedTranslationJobs()` into a standalone Node worker process/container sharing the same MongoDB Atlas database and S3 bucket so API latency stays unaffected.

## 5. Privacy, Consent & Data Retention

- Original videos remain untouched; subtitles (`.vtt`, `.srt`) and dubbed audio (`.mp3`) live in private folders via `IStorageAdapter` (`local` or private AWS S3 presigned URLs).
- Pending/rejected moderation videos remain private: viewers cannot query subtitles or dubbed audio for unapproved videos (`403 VIDEO_NOT_PUBLIC`).
- Dubbed voices use standard licensed synthetic neural voices clearly labeled AI-generated—never cloning real creator voices without a dedicated lawful consent workflow.
- Deleting an original video automatically purges derived subtitle/audio storage objects and translation records.
