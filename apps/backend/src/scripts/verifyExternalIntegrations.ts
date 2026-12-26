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

  // 3. Cloud Media Storage Connectivity Check (Cloudinary or AWS S3/R2)
  if (env.STORAGE_PROVIDER === 'cloudinary') {
    if (env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) {
      try {
        const auth = Buffer.from(
          `${env.CLOUDINARY_API_KEY}:${env.CLOUDINARY_API_SECRET}`,
        ).toString('base64');
        const res = await fetch(
          `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.CLOUDINARY_CLOUD_NAME)}/ping`,
          { headers: { Authorization: `Basic ${auth}` } },
        );
        if (res.ok) {
          report.storage = {
            status: 'VERIFIED',
            detail: `Cloudinary ping succeeded for cloud ${env.CLOUDINARY_CLOUD_NAME}`,
          };
        } else {
          report.storage = {
            status: 'FAILED',
            detail: `Cloudinary ping returned HTTP ${res.status}`,
          };
        }
      } catch (err) {
        report.storage = {
          status: 'FAILED',
          detail: err instanceof Error ? err.message : 'Cloudinary ping failed',
        };
      }
    } else {
      report.storage = {
        status: 'BLOCKED_PENDING_CREDENTIALS',
        detail:
          'STORAGE_PROVIDER=cloudinary but CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET are missing',
      };
    }
  } else if (env.STORAGE_PROVIDER === 's3' && env.S3_BUCKET && env.S3_REGION) {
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
      report.storage = {
        status: 'VERIFIED',
        detail: `HeadBucket succeeded for ${env.S3_BUCKET} in ${env.S3_REGION}`,
      };
    } catch (err) {
      report.storage = {
        status: 'FAILED',
        detail: err instanceof Error ? err.message : 'S3 bucket check failed',
      };
    }
  } else {
    report.storage = {
      status: 'LOCAL_STORAGE_ACTIVE',
      detail: 'STORAGE_PROVIDER=local; set cloudinary or s3 for cloud storage check',
    };
  }

  // 4. Transactional Email (Brevo) & Push (FCM) Readiness Check
  if (env.BREVO_API_KEY) {
    try {
      const res = await fetch('https://api.brevo.com/v3/account', {
        headers: { 'api-key': env.BREVO_API_KEY },
      });
      report.brevo = res.ok
        ? { status: 'VERIFIED', detail: 'Brevo account API key authenticated cleanly' }
        : { status: 'FAILED', detail: `Brevo /v3/account returned HTTP ${res.status}` };
    } catch (err) {
      report.brevo = {
        status: 'FAILED',
        detail: err instanceof Error ? err.message : 'Brevo verification failed',
      };
    }
  } else {
    report.brevo = {
      status: 'BLOCKED_PENDING_CREDENTIALS',
      detail: 'BREVO_API_KEY not set in environment',
    };
  }

  if (env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    report.fcm = {
      status: 'CONFIGURED',
      detail: `Firebase server service account configured for project ${env.FIREBASE_PROJECT_ID}`,
    };
  } else {
    report.fcm = {
      status: 'BLOCKED_PENDING_CREDENTIALS',
      detail: 'FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY not set',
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
