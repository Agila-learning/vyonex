import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

describe('Stage 13 Batch 8: Pre-Release Polish Verification (Unit)', () => {
  it('enforces focus and AppState pause + unmount unload in UploadVideoScreen without auto-playing or blocking manual controls', () => {
    const uploadSource = fs.readFileSync(
      path.resolve(process.cwd(), '../user-mobile/src/screens/UploadVideoScreen.tsx'),
      'utf8',
    );

    expect(uploadSource).toContain("import { useIsFocused } from '@react-navigation/native';");
    expect(uploadSource).toContain('AppState');
    expect(uploadSource).toContain('AppStateStatus');
    expect(uploadSource).toContain('const isScreenFocused = useIsFocused();');
    expect(uploadSource).toContain("AppState.addEventListener('change'");
    expect(uploadSource).toContain('const canPlayPreview = isScreenFocused && isAppActive;');
    expect(uploadSource).toContain('previewVideoRef.current?.pauseAsync()');
    expect(uploadSource).toContain('playerRef.current?.stopAsync()');
    expect(uploadSource).toContain('playerRef.current?.unloadAsync()');
    expect(uploadSource).toContain('useNativeControls');
    expect(uploadSource).toContain('shouldPlay={canPlayPreview ? undefined : false}');
  });

  it('removes dev port-5000 wording from Admin Web LoginPage while preserving auth & MFA error handling', () => {
    const adminLoginSource = fs.readFileSync(
      path.resolve(process.cwd(), '../admin-web/src/pages/LoginPage.tsx'),
      'utf8',
    );

    expect(adminLoginSource).not.toContain('5000');
    expect(adminLoginSource).not.toContain('Failed to fetch');
    expect(adminLoginSource).not.toMatch(/onrender\.com|localhost/);
    expect(adminLoginSource).toContain(
      'Unable to connect right now. Check your internet connection and try again.',
    );
    expect(adminLoginSource).toContain("err.code === 'ADMIN_MFA_REQUIRED'");
    expect(adminLoginSource).toContain("err.code === 'INVALID_MFA_CODE'");
    expect(adminLoginSource).toContain('setFeedback(err.message)');
  });

  it('updates customer-facing billing fallbacks to FIC VYONEX while preserving legal merchant identity', () => {
    const planModelSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/modules/subscriptions/models/planAndConfig.model.ts'),
      'utf8',
    );
    const subSvcSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/modules/subscriptions/subscription.service.ts'),
      'utf8',
    );
    const rzpClientSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/modules/subscriptions/razorpayClient.ts'),
      'utf8',
    );

    // Registered legal merchant name must remain preserved
    expect(planModelSrc).toContain("default: 'VYONEX Technologies'");
    expect(planModelSrc).toContain(
      'Full access to FIC VYONEX Pro Creator & Brand Analytics dashboards',
    );

    expect(subSvcSrc).toContain("customerName: user?.fullName ?? 'FIC VYONEX Member'");
    expect(subSvcSrc).toContain("planName: sub?.planName ?? 'FIC VYONEX Premium'");
    expect(subSvcSrc).toContain("name: 'FIC VYONEX Premium'");
    expect(subSvcSrc).toContain("name: 'FIC VYONEX Free'");
    expect(subSvcSrc).toContain("name: 'FIC VYONEX Premium Annual'");
    expect(subSvcSrc).toContain("name: 'FIC VYONEX Business'");
    expect(subSvcSrc).toContain("name: 'FIC VYONEX Enterprise'");
    expect(rzpClientSrc).toContain("'FIC VYONEX Member'");
  });
});
