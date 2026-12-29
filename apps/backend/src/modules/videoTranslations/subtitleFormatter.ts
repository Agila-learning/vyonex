import {
  SubtitleCue,
  TranscriptSegment,
  TRANSLATION_LANGUAGE_CODES,
  TranslationLanguageCode,
} from '@vyonex/shared-types';

const NAME_TO_CODE: Record<string, TranslationLanguageCode> = {
  english: 'EN',
  en: 'EN',
  tamil: 'TA',
  ta: 'TA',
  hindi: 'HI',
  hi: 'HI',
  telugu: 'TE',
  te: 'TE',
  kannada: 'KN',
  kn: 'KN',
  malayalam: 'ML',
  ml: 'ML',
  marathi: 'MR',
  mr: 'MR',
  urdu: 'UR',
  ur: 'UR',
  bengali: 'BN',
  bn: 'BN',
  gujarati: 'GU',
  gu: 'GU',
  punjabi: 'PA',
  pa: 'PA',
};

const CODE_TO_NAME: Record<TranslationLanguageCode, string> = {
  EN: 'English',
  TA: 'Tamil',
  HI: 'Hindi',
  TE: 'Telugu',
  KN: 'Kannada',
  ML: 'Malayalam',
  MR: 'Marathi',
  UR: 'Urdu',
  BN: 'Bengali',
  GU: 'Gujarati',
  PA: 'Punjabi',
};

export function getLanguageDisplayName(code: TranslationLanguageCode): string {
  return CODE_TO_NAME[code] ?? code;
}

export function normalizeLanguageToCode(
  input?: string,
  fallback: TranslationLanguageCode = 'EN',
): TranslationLanguageCode {
  if (!input) return fallback;
  const trimmed = input.trim().toLowerCase();
  if (NAME_TO_CODE[trimmed]) return NAME_TO_CODE[trimmed];
  const upper = input.trim().toUpperCase();
  if ((TRANSLATION_LANGUAGE_CODES as readonly string[]).includes(upper)) {
    return upper as TranslationLanguageCode;
  }
  return fallback;
}

export function languageCodeToName(code: TranslationLanguageCode): string {
  return CODE_TO_NAME[code] ?? 'English';
}

function formatMsTimestamp(ms: number, separator: '.' | ','): string {
  const safeMs = Math.max(0, Math.floor(ms));
  const hours = Math.floor(safeMs / 3_600_000);
  const minutes = Math.floor((safeMs % 3_600_000) / 60_000);
  const seconds = Math.floor((safeMs % 60_000) / 1000);
  const millis = safeMs % 1000;
  return (
    `${String(hours).padStart(2, '0')}:` +
    `${String(minutes).padStart(2, '0')}:` +
    `${String(seconds).padStart(2, '0')}${separator}` +
    `${String(millis).padStart(3, '0')}`
  );
}

function sanitizeCueText(text: string, rtl: boolean): string {
  // Prevent WEBVTT injection of "-->" or unsafe tags while preserving clean Unicode
  const cleaned = text
    .replace(/\r\n/g, '\n')
    .replace(/-->/g, '→')
    .replace(/[<>]/g, '')
    .trim();

  // Wrap lines cleanly if longer than 44 chars and preserve readable line breaks
  const words = cleaned.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= 44) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  const joined = lines.join('\n');

  // Wrap Urdu / RTL cues with Unicode RLE (\u202B) & PDF (\u202C) directional marks
  return rtl ? `\u202B${joined}\u202C` : joined;
}

export function normalizeSubtitleCues(
  segments: Array<{ startMs: number; endMs: number; text: string }>,
  rtl: boolean,
): SubtitleCue[] {
  const sorted = [...segments].sort((a, b) => a.startMs - b.startMs);
  const cues: SubtitleCue[] = [];
  let prevEndMs = 0;

  for (let i = 0; i < sorted.length; i++) {
    const seg = sorted[i];
    const startMs = Math.max(prevEndMs, Math.max(0, Math.floor(seg.startMs)));
    // Ensure readable minimum cue duration without exceeding next start if possible
    const rawEnd = Math.max(startMs + 500, Math.floor(seg.endMs));
    const nextSegStart = sorted[i + 1]?.startMs;
    const endMs =
      nextSegStart !== undefined && nextSegStart > startMs + 500
        ? Math.min(rawEnd, Math.floor(nextSegStart))
        : rawEnd;

    const text = sanitizeCueText(seg.text, rtl);
    if (!text) continue;

    cues.push({
      index: cues.length + 1,
      startMs,
      endMs,
      text,
      rtl,
    });
    prevEndMs = endMs;
  }

  return cues;
}

export function buildWebVtt(
  segments: Array<{ startMs: number; endMs: number; text: string }>,
  rtl: boolean,
): { content: string; cues: SubtitleCue[] } {
  const cues = normalizeSubtitleCues(segments, rtl);
  const lines: string[] = ['WEBVTT', ''];
  for (const cue of cues) {
    lines.push(
      `${formatMsTimestamp(cue.startMs, '.')} --> ${formatMsTimestamp(cue.endMs, '.')}`,
    );
    lines.push(cue.text);
    lines.push('');
  }
  return { content: lines.join('\n'), cues };
}

export function buildSrt(
  segments: Array<{ startMs: number; endMs: number; text: string }>,
  rtl: boolean,
): { content: string; cues: SubtitleCue[] } {
  const cues = normalizeSubtitleCues(segments, rtl);
  const lines: string[] = [];
  for (const cue of cues) {
    lines.push(String(cue.index));
    lines.push(
      `${formatMsTimestamp(cue.startMs, ',')} --> ${formatMsTimestamp(cue.endMs, ',')}`,
    );
    lines.push(cue.text);
    lines.push('');
  }
  return { content: lines.join('\n'), cues };
}

function parseTimestampMs(ts: string): number {
  const match = ts.trim().match(/^(\d{2}):(\d{2}):(\d{2})[.,](\d{3})$/);
  if (!match) return -1;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3]);
  const ms = Number(match[4]);
  return h * 3_600_000 + m * 60_000 + s * 1000 + ms;
}

export function validateSubtitleContent(
  content: string,
  format: 'VTT' | 'SRT',
): { valid: boolean; cueCount: number; error?: string } {
  const trimmed = content.trim();
  if (!trimmed) {
    return { valid: false, cueCount: 0, error: 'Subtitle file is empty' };
  }
  if (format === 'VTT' && !trimmed.startsWith('WEBVTT')) {
    return { valid: false, cueCount: 0, error: 'Missing WEBVTT header' };
  }

  const timeLines = trimmed
    .split(/\r?\n/)
    .filter((line) => line.includes('-->'));
  if (timeLines.length === 0) {
    return { valid: false, cueCount: 0, error: 'Subtitle file contains no timed cues' };
  }

  let prevEnd = 0;
  for (const line of timeLines) {
    const [startRaw, endRaw] = line.split('-->');
    if (!startRaw || !endRaw) {
      return { valid: false, cueCount: 0, error: `Malformed cue timing: ${line}` };
    }
    const startMs = parseTimestampMs(startRaw);
    const endMs = parseTimestampMs(endRaw);
    if (startMs < 0 || endMs <= startMs) {
      return { valid: false, cueCount: 0, error: `Invalid cue range: ${line}` };
    }
    if (startMs < prevEnd) {
      return { valid: false, cueCount: 0, error: `Overlapping subtitle cue: ${line}` };
    }
    prevEnd = endMs;
  }

  return { valid: true, cueCount: timeLines.length };
}

export function cleanupTranscriptSegments(segments: TranscriptSegment[]): TranscriptSegment[] {
  return segments
    .map((seg, i) => ({
      ...seg,
      index: i,
      startMs: Math.max(0, Math.round(seg.startMs)),
      endMs: Math.max(Math.round(seg.startMs) + 300, Math.round(seg.endMs)),
      text: seg.text.replace(/\s+/g, ' ').trim(),
    }))
    .filter((seg) => seg.text.length > 0);
}
