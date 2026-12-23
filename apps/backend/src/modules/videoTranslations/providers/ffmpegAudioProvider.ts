import { spawn } from 'child_process';
import fs from 'fs';
import ffmpegStatic from 'ffmpeg-static';
import { AppError, BadRequestError } from '../../../common/errors/AppError';
import { getEnv } from '../../../config/env';
import {
  AudioExtractionResult,
  DubbedAssemblyResult,
  IAudioProcessingProvider,
} from './providerInterfaces';

function resolveFfmpegPath(): string {
  const env = getEnv();
  const bin = env.FFMPEG_PATH || (typeof ffmpegStatic === 'string' ? ffmpegStatic : '');
  if (!bin) {
    throw new AppError({
      message: 'FFmpeg binary path is not configured or available on this host',
      statusCode: 503,
      code: 'FFMPEG_UNAVAILABLE',
    });
  }
  return bin;
}

function parseDurationFromFfmpegStderr(stderr: string): number {
  const matches = [...stderr.matchAll(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/g)];
  if (matches.length === 0) return 0;
  const last = matches[matches.length - 1];
  return Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
}

function runFfmpeg(args: string[], timeoutMs = 120_000): Promise<{ stderr: string }> {
  const ffmpegPath = resolveFfmpegPath();
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { windowsHide: true });
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(
        new AppError({
          message: 'FFmpeg processing exceeded timeout limit',
          statusCode: 504,
          code: 'AUDIO_PROCESSING_TIMEOUT',
        }),
      );
    }, timeoutMs);

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 32_768) {
        stderr = stderr.slice(-16_384);
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(
        new AppError({
          message: `Failed to execute FFmpeg: ${err.message}`,
          statusCode: 500,
          code: 'FFMPEG_EXEC_ERROR',
        }),
      );
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve({ stderr });
        return;
      }
      if (
        stderr.includes('does not contain any stream') ||
        stderr.includes('matches no streams')
      ) {
        reject(
          new BadRequestError(
            'Uploaded video has no audio track to transcribe',
            'VIDEO_HAS_NO_AUDIO',
          ),
        );
        return;
      }
      reject(
        new AppError({
          message: `FFmpeg failed (exit ${code}): ${stderr.slice(-400)}`,
          statusCode: 422,
          code: 'CORRUPT_MEDIA_STREAM',
        }),
      );
    });
  });
}

export class FfmpegAudioProcessingProvider implements IAudioProcessingProvider {
  public readonly name = 'FFMPEG';

  async extractAudioFromVideo(params: {
    inputVideoPath: string;
    outputAudioPath: string;
    timeoutMs?: number;
  }): Promise<AudioExtractionResult> {
    const { stderr } = await runFfmpeg(
      [
        '-y',
        '-i',
        params.inputVideoPath,
        '-vn',
        '-acodec',
        'libmp3lame',
        '-ar',
        '16000',
        '-ac',
        '1',
        '-b:a',
        '48k',
        params.outputAudioPath,
      ],
      params.timeoutMs ?? 120_000,
    );

    const stat = await fs.promises.stat(params.outputAudioPath);
    if (!stat.size) {
      throw new BadRequestError('Extracted audio stream is empty', 'EMPTY_AUDIO_STREAM');
    }

    const parsedDuration = Math.max(1, Math.round(parseDurationFromFfmpegStderr(stderr)));
    return {
      durationSeconds: parsedDuration,
      sampleRateHz: 16000,
      channels: 1,
      sizeBytes: stat.size,
    };
  }

  async assembleDubbedAudioTrack(params: {
    segmentClips: Array<{ startMs: number; endMs: number; filePath: string }>;
    totalDurationSeconds: number;
    outputAudioPath: string;
    timeoutMs?: number;
  }): Promise<DubbedAssemblyResult> {
    if (params.segmentClips.length === 0) {
      throw new BadRequestError('No dubbed audio segments to assemble', 'NO_DUBBED_SEGMENTS');
    }

    if (params.segmentClips.length === 1 && params.segmentClips[0].startMs <= 200) {
      await fs.promises.copyFile(params.segmentClips[0].filePath, params.outputAudioPath);
    } else {
      const inputs: string[] = ['-y'];
      const filters: string[] = [];
      const mixInputs: string[] = [];

      params.segmentClips.forEach((clip, idx) => {
        inputs.push('-i', clip.filePath);
        const delayMs = Math.max(0, Math.round(clip.startMs));
        filters.push(`[${idx}:a]adelay=${delayMs}|${delayMs}[a${idx}]`);
        mixInputs.push(`[a${idx}]`);
      });

      const filterComplex =
        `${filters.join(';')};` +
        `${mixInputs.join('')}amix=inputs=${params.segmentClips.length}:duration=longest:normalize=0[out]`;

      await runFfmpeg(
        [
          ...inputs,
          '-filter_complex',
          filterComplex,
          '-map',
          '[out]',
          '-acodec',
          'libmp3lame',
          '-ar',
          '24000',
          '-ac',
          '1',
          params.outputAudioPath,
        ],
        params.timeoutMs ?? 120_000,
      );
    }

    const audioBuffer = await fs.promises.readFile(params.outputAudioPath);
    if (audioBuffer.length === 0) {
      throw new AppError({
        message: 'Assembled dubbed audio file is empty',
        statusCode: 500,
        code: 'DUBBED_AUDIO_INVALID',
      });
    }

    return {
      audioBuffer,
      durationSeconds: Math.max(1, params.totalDurationSeconds),
      sizeBytes: audioBuffer.length,
    };
  }
}
