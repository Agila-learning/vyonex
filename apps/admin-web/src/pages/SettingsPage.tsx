import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  Database,
  HardDrive,
  KeyRound,
  LogOut,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {
  AdminAuditLogEntry,
  AdminMfaSetupResponse,
  AdminOperationsHealthResponse,
  HealthCheckResponse,
  PERMISSIONS,
} from '@vyonex/shared-types';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  FilterBar,
  Skeleton,
  Table,
  TableColumn,
  useToast,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { adminApi } from '../lib/api';

export const SettingsPage: React.FC = () => {
  const { user, permissions, logout, refreshSession } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const [health, setHealth] = useState<HealthCheckResponse | null>(null);
  const [opsHealth, setOpsHealth] = useState<AdminOperationsHealthResponse | null>(null);
  const [loadingOps, setLoadingOps] = useState(false);
  const [logs, setLogs] = useState<AdminAuditLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [logSearch, setLogSearch] = useState('');
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const [mfaSetup, setMfaSetup] = useState<AdminMfaSetupResponse | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  const canViewOpsHealth = permissions.includes(PERMISSIONS.ADMIN_DASHBOARD_VIEW);

  const loadOperationsHealth = useCallback(async () => {
    if (!canViewOpsHealth) return;
    setLoadingOps(true);
    try {
      const res = await adminApi.admin.getOperationsHealth();
      setOpsHealth(res.data);
    } catch {
      // Non-fatal if restricted or temporarily unreachable
    } finally {
      setLoadingOps(false);
    }
  }, [canViewOpsHealth]);

  useEffect(() => {
    void (async () => {
      try {
        const [healthRes, logsRes] = await Promise.all([
          adminApi.health.check(),
          adminApi.admin.listAuditLogs(1, 25),
        ]);
        setHealth(healthRes.data);
        setLogs(logsRes.data.items);
      } catch {
        // Keep page usable even if health check fails
      } finally {
        setLoadingLogs(false);
      }
    })();
    void loadOperationsHealth();
  }, [loadOperationsHealth]);

  const handleInitiateMfa = async () => {
    setMfaBusy(true);
    try {
      const res = await adminApi.admin.setupMfa();
      setMfaSetup(res.data);
      setMfaCode('');
      showToast(
        'MFA Secret Generated',
        'Add the authenticator key in your app and confirm with a 6-digit code.',
        'info',
      );
    } catch (err) {
      showToast('MFA Setup Failed', err instanceof Error ? err.message : 'Unable to start MFA setup', 'error');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleEnableMfa = async () => {
    if (!/^\d{6}$/.test(mfaCode.trim())) {
      showToast('Invalid Code', 'Enter a 6-digit TOTP verification code.', 'error');
      return;
    }
    setMfaBusy(true);
    try {
      await adminApi.admin.enableMfa(mfaCode.trim());
      setMfaSetup(null);
      setMfaCode('');
      await refreshSession();
      showToast('MFA Enabled', 'Super Admin TOTP MFA is now enforced at login.', 'success');
    } catch (err) {
      showToast('Verification Failed', err instanceof Error ? err.message : 'Invalid TOTP code', 'error');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleDisableMfa = async () => {
    if (!/^\d{6}$/.test(mfaCode.trim())) {
      showToast('Invalid Code', 'Enter your current 6-digit TOTP code to disable MFA.', 'error');
      return;
    }
    setMfaBusy(true);
    try {
      await adminApi.admin.disableMfa(mfaCode.trim());
      setMfaCode('');
      await refreshSession();
      showToast('MFA Disabled', 'TOTP MFA has been disabled for this account.', 'info');
    } catch (err) {
      showToast('Disable Failed', err instanceof Error ? err.message : 'Invalid TOTP code', 'error');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleLogoutAll = async () => {
    setRevoking(true);
    try {
      await adminApi.auth.logoutAll();
      showToast('Sessions Revoked', 'Logged out of all administrator devices.', 'success');
      await logout();
    } finally {
      setRevoking(false);
      setConfirmLogoutOpen(false);
    }
  };

  const filteredLogs = logs.filter((l) => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      l.action.toLowerCase().includes(q) ||
      l.actorEmail.toLowerCase().includes(q) ||
      l.targetType.toLowerCase().includes(q)
    );
  });

  const columns: TableColumn<AdminAuditLogEntry>[] = [
    { key: 'action', header: 'Action', render: (l) => <Badge variant="navy" dot>{l.action}</Badge> },
    { key: 'actor', header: 'Actor', render: (l) => <span className="text-xs">{l.actorEmail}</span> },
    {
      key: 'target',
      header: 'Target',
      render: (l) => (
        <span className="text-xs text-[#64748B]">
          {l.targetType} {l.targetId ? `· ${l.targetId}` : ''}
        </span>
      ),
    },
    {
      key: 'time',
      header: 'Timestamp',
      render: (l) => (
        <span className="text-xs text-[#64748B]">{new Date(l.createdAt).toLocaleString()}</span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-[#172033] dark:text-slate-100">
          Settings &amp; Security Audit
        </h2>
        <p className="mt-1 text-sm text-[#64748B] dark:text-slate-400">
          Manage administrator preferences, inspect backend health, and review security audit logs.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Administrator Session" subtitle={user?.email}>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Display Theme</span>
              <Button
                variant="outline"
                size="sm"
                onClick={toggleTheme}
                leftIcon={theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
              >
                {theme === 'light' ? 'Switch to Dark' : 'Switch to Light'}
              </Button>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Revoke All Devices</span>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setConfirmLogoutOpen(true)}
                leftIcon={<LogOut className="h-3.5 w-3.5" />}
              >
                Logout Everywhere
              </Button>
            </div>
          </div>
        </Card>

        <Card
          title="Central Backend Health"
          subtitle={adminApi.getBaseUrl()}
          action={
            <Badge variant={health?.status === 'ok' ? 'success' : 'warning'} dot>
              {health?.status ?? 'Checking'}
            </Badge>
          }
        >
          <div className="space-y-2 text-xs text-[#64748B] dark:text-slate-300">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#356DF3]" />
              <span>Environment: {health?.environment ?? '—'}</span>
            </div>
            <p>Database status: {health?.database.status ?? '—'}</p>
            <p>Uptime: {health ? `${health.uptimeSeconds}s` : '—'}</p>
          </div>
        </Card>
      </div>

      {/* Super Admin TOTP MFA Card */}
      <Card
        title="Super Admin TOTP Multi-Factor Authentication"
        subtitle="Protect control centre logins with time-based 6-digit authenticator codes and replay protection."
        action={
          <Badge variant={user?.adminMfaEnabled ? 'success' : 'warning'} dot>
            {user?.adminMfaEnabled ? 'MFA Enabled' : 'MFA Off'}
          </Badge>
        }
      >
        <div className="space-y-4">
          {!user?.adminMfaEnabled ? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  size="sm"
                  onClick={() => void handleInitiateMfa()}
                  isLoading={mfaBusy}
                  leftIcon={<KeyRound className="h-3.5 w-3.5" />}
                >
                  {mfaSetup ? 'Regenerate Setup Secret' : 'Generate Authenticator Secret'}
                </Button>
                <span className="text-xs text-[#64748B]">
                  Scan or enter the Base32 secret in Google Authenticator, Authy, or 1Password.
                </span>
              </div>
              {mfaSetup && (
                <div className="space-y-3 rounded-xl border border-[#DCE4F2] bg-[#F5F7FC] p-4 dark:border-slate-700 dark:bg-slate-800/50">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
                      Manual Setup Key (Keep Confidential)
                    </p>
                    <p className="mt-1 select-all font-mono text-sm font-bold text-[#14213D] dark:text-slate-100">
                      {mfaSetup.secret}
                    </p>
                    <p className="mt-1 break-all font-mono text-[11px] text-[#64748B]">
                      {mfaSetup.otpauthUrl}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="w-48">
                      <label className="mb-1 block text-xs font-semibold text-[#172033] dark:text-slate-200">
                        Verify 6-Digit Code
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={mfaCode}
                        onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="123456"
                        className="h-9 w-full rounded-lg border border-[#DCE4F2] bg-white px-3 text-sm tracking-widest text-[#172033] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <Button
                      size="sm"
                      onClick={() => void handleEnableMfa()}
                      isLoading={mfaBusy}
                      leftIcon={<ShieldCheck className="h-3.5 w-3.5" />}
                    >
                      Verify &amp; Enable MFA
                    </Button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-56">
                <label className="mb-1 block text-xs font-semibold text-[#172033] dark:text-slate-200">
                  Current 6-Digit Code to Disable MFA
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="h-9 w-full rounded-lg border border-[#DCE4F2] bg-white px-3 text-sm tracking-widest text-[#172033] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <Button
                variant="danger"
                size="sm"
                onClick={() => void handleDisableMfa()}
                isLoading={mfaBusy}
              >
                Disable MFA
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* Operational Health Dashboard */}
      {canViewOpsHealth && (
        <Card
          title="Operational Health &amp; Background Workers"
          subtitle="Live runtime metrics, database &amp; storage status, error telemetry, and worker heartbeats (no secrets exposed)."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadOperationsHealth()}
              isLoading={loadingOps}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Refresh
            </Button>
          }
        >
          {opsHealth ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-[#E5EAF3] p-3 dark:border-slate-700">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#64748B]">
                    <Database className="h-3.5 w-3.5 text-[#356DF3]" /> Database
                  </div>
                  <p className="mt-1 text-sm font-bold text-[#172033] dark:text-slate-100">
                    {opsHealth.database.status} (state {opsHealth.database.readyState})
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5EAF3] p-3 dark:border-slate-700">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#64748B]">
                    <HardDrive className="h-3.5 w-3.5 text-[#8055E8]" /> Media Storage
                  </div>
                  <p className="mt-1 text-sm font-bold uppercase text-[#172033] dark:text-slate-100">
                    {opsHealth.storage?.driver ?? 'local'} · {opsHealth.storage?.status ?? 'ok'}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5EAF3] p-3 dark:border-slate-700">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#64748B]">
                    <Cpu className="h-3.5 w-3.5 text-[#35C9D0]" /> Process Memory
                  </div>
                  <p className="mt-1 text-sm font-bold text-[#172033] dark:text-slate-100">
                    {opsHealth.memoryMb.heapUsed} MB heap / {opsHealth.memoryMb.rss} MB RSS
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5EAF3] p-3 dark:border-slate-700">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#64748B]">
                    <Activity className="h-3.5 w-3.5 text-[#F59E0B]" /> Translation Queue
                  </div>
                  <p className="mt-1 text-sm font-bold text-[#172033] dark:text-slate-100">
                    {opsHealth.queues.translationQueued} queued · {opsHealth.queues.translationFailed} failed
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 rounded-xl bg-[#F5F7FC] px-4 py-2.5 text-xs text-[#64748B] dark:bg-slate-800/50 dark:text-slate-300">
                <span>Requests: <strong>{opsHealth.monitoring.totalRequests}</strong></span>
                <span>5xx Errors: <strong>{opsHealth.monitoring.total5xxErrors}</strong></span>
                <span>Auth Fails (15m): <strong>{opsHealth.monitoring.authFailuresLast15m}</strong></span>
                <span>Payment Fails (1h): <strong>{opsHealth.monitoring.paymentFailuresLast1h}</strong></span>
                <span>Instance: <strong>{opsHealth.instanceId}</strong></span>
              </div>

              {opsHealth.workers.length === 0 ? (
                <p className="text-xs text-[#64748B]">No active worker heartbeats recorded yet.</p>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {opsHealth.workers.map((w) => (
                    <div
                      key={`${w.workerKey}-${w.instanceId}`}
                      className="flex items-center justify-between rounded-xl border border-[#E5EAF3] px-3.5 py-2.5 text-xs dark:border-slate-700"
                    >
                      <div>
                        <p className="font-bold text-[#172033] dark:text-slate-100">{w.workerKey}</p>
                        <p className="text-[#64748B]">
                          Processed {w.processedCount} · Failed {w.failedCount} ·{' '}
                          {new Date(w.lastHeartbeatAt).toLocaleTimeString()}
                        </p>
                        {w.lastErrorMessage && (
                          <p className="mt-0.5 text-[#DC2626]">{w.lastErrorMessage}</p>
                        )}
                      </div>
                      <Badge variant={w.status === 'RUNNING' ? 'success' : 'warning'}>
                        {w.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-[#64748B]">Loading operational metrics...</p>
          )}
        </Card>
      )}

      <FilterBar
        searchValue={logSearch}
        onSearchChange={setLogSearch}
        searchPlaceholder="Filter audit trail by action, actor email, or target..."
        onClearAll={() => setLogSearch('')}
      />

      <Card title="Administrative Audit Logs" subtitle="Immutable operational security history">
        {loadingLogs ? (
          <div className="space-y-3 py-4">
            {[1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-10 w-full" />
            ))}
          </div>
        ) : (
          <Table columns={columns} data={filteredLogs} rowKey={(l) => l.id} />
        )}
      </Card>

      <ConfirmDialog
        open={confirmLogoutOpen}
        onClose={() => setConfirmLogoutOpen(false)}
        onConfirm={() => void handleLogoutAll()}
        title="Revoke All Admin Sessions?"
        description="This immediately invalidates active refresh tokens across every device signed into this administrator account."
        confirmLabel="Revoke All Sessions"
        destructive
        loading={revoking}
      />
    </div>
  );
};
