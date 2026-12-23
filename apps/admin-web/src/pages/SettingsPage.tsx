import React, { useEffect, useState } from 'react';
import { Activity, LogOut, Moon, Sun } from 'lucide-react';
import { AdminAuditLogEntry, HealthCheckResponse } from '@vyonex/shared-types';
import { Badge, Button, Card, Table, TableColumn } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { adminApi } from '../lib/api';

export const SettingsPage: React.FC = () => {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [health, setHealth] = useState<HealthCheckResponse | null>(null);
  const [logs, setLogs] = useState<AdminAuditLogEntry[]>([]);

  useEffect(() => {
    void (async () => {
      try {
        const [healthRes, logsRes] = await Promise.all([
          adminApi.health.check(),
          adminApi.admin.listAuditLogs(1, 20),
        ]);
        setHealth(healthRes.data);
        setLogs(logsRes.data.items);
      } catch {
        // Keep page usable even if health check fails
      }
    })();
  }, []);

  const handleLogoutAll = async () => {
    await adminApi.auth.logoutAll();
    await logout();
  };

  const columns: TableColumn<AdminAuditLogEntry>[] = [
    { key: 'action', header: 'Action', render: (l) => <Badge variant="navy">{l.action}</Badge> },
    { key: 'actor', header: 'Actor', render: (l) => <span className="text-xs">{l.actorEmail}</span> },
    {
      key: 'target',
      header: 'Target',
      render: (l) => (
        <span className="text-xs text-slate-500">
          {l.targetType} {l.targetId ? `· ${l.targetId}` : ''}
        </span>
      ),
    },
    {
      key: 'time',
      header: 'Timestamp',
      render: (l) => (
        <span className="text-xs text-slate-400">{new Date(l.createdAt).toLocaleString()}</span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-[#172033] dark:text-slate-100">
          Settings & Security Audit
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Manage administrator preferences, inspect backend health, and review security audit logs.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Administrator Session" subtitle={user?.email}>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Display Theme</span>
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
              <span className="text-slate-500">Revoke All Devices</span>
              <Button
                variant="danger"
                size="sm"
                onClick={handleLogoutAll}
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
            <Badge variant={health?.status === 'ok' ? 'success' : 'warning'}>
              {health?.status ?? 'Checking'}
            </Badge>
          }
        >
          <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#356DF3]" />
              <span>Environment: {health?.environment ?? '—'}</span>
            </div>
            <p>Database status: {health?.database.status ?? '—'}</p>
            <p>Uptime: {health ? `${health.uptimeSeconds}s` : '—'}</p>
          </div>
        </Card>
      </div>

      <Card title="Administrative Audit Logs" subtitle="Immutable operational security history">
        <Table columns={columns} data={logs} rowKey={(l) => l.id} />
      </Card>
    </div>
  );
};
