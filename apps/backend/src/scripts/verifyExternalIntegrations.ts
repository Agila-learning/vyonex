import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import OpenAI from 'openai';
import Razorpay from 'razorpay';
import { getEnv } from '../config/env';
import { logger } from '../config/logger';

async function verifyExternalIntegrations(): Promise<void> {
  const env = getEnv();
  const report: Record<string, { status: string; detail: string }> = {};

  // 1. Razorpay Sandbox / Live Plan Connectivity Check (read-only, never creates a charge)
  if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
    try {
      const rp = new Razorpay({
        key_id: env.RAZORPAY_KEY_ID,
        key_secret: env.RAZORPAY_KEY_SECRET,
      });
      if (env.RAZORPAY_PLAN_ID_MONTHLY) {
        const plan = await rp.plans.fetch(env.RAZORPAY_PLAN_ID_MONTHLY);
        report.razorpay = {
          status: 'VERIFIED',
          detail: `Connected (${env.RAZORPAY_MODE}); plan ${plan.id} verified`,
        };
      } else {
        await rp.plans.all({ count: 1 });
        report.razorpay = {
          status: 'PARTIAL',
          detail: `API credentials valid (${env.RAZORPAY_MODE}); set RAZORPAY_PLAN_ID_MONTHLY`,
        };
      }
    } catch (err) {
      report.razorpay = {
        status: 'FAILED',
        detail: err instanceof Error ? err.message : 'Razorpay verification error',
      };
    }
  } else {
    report.razorpay = {
      status: 'BLOCKED_PENDING_CREDENTIALS',
      detail: 'RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET not set in environment',
    };
  }

  // 2. OpenAI API Read-Only Models Check (Whisper / GPT / TTS availability)
  if (env.OPENAI_API_KEY) {
    try {
      const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY });
      const models = await openai.models.list();
      report.openai = {
        status: 'VERIFIED',
        detail: `Connected cleanly (${models.data.length} models accessible)`,
      };
    } catch (err) {
      report.openai = {
        status: 'FAILED',
        detail: err instanceof Error ? err.message : 'OpenAI verification error',
      };
    }
  } else {
    report.openai = {
      status: 'BLOCKED_PENDING_CREDENTIALS',
      detail: 'OPENAI_API_KEY not set; deterministic mock providers active for test suite',
    };
  }

  // 3. AWS S3 Bucket Connectivity Check
  if (env.STORAGE_PROVIDER === 's3' && env.S3_BUCKET && env.S3_REGION) {
    try {
      const s3 = new S3Client({
        region: env.S3_REGION,
        ...(env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
          ? {
              credentials: {
                accessKeyId: env.S3_ACCESS_KEY_ID,
                secretAccessKey: env.S3_SECRET_ACCESS_KEY,
              },
            }
          : {}),
      });
      await s3.send(new HeadBucketCommand({ Bucket: env.S3_BUCKET }));
      report.s3 = {
        status: 'VERIFIED',
        detail: `HeadBucket succeeded for ${env.S3_BUCKET} in ${env.S3_REGION}`,
      };
    } catch (err) {
      report.s3 = {
        status: 'FAILED',
        detail: err instanceof Error ? err.message : 'S3 bucket check failed',
      };
    }
  } else {
    report.s3 = {
      status: 'LOCAL_STORAGE_ACTIVE',
      detail: 'STORAGE_PROVIDER=local; set STORAGE_PROVIDER=s3 with S3_BUCKET/S3_REGION for cloud check',
    };
  }

  logger.info('External integration verification report', { report });
}

verifyExternalIntegrations().catch((err) => {
  logger.error('Integration verification crashed', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
