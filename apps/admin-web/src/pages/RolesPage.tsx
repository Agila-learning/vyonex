import React, { useEffect, useState } from 'react';
import { Save, Shield } from 'lucide-react';
import {
  AccountRole,
  PermissionDefinition,
  PermissionKey,
  RoleDefinition,
} from '@vyonex/shared-types';
import { Badge, Button, Card, Skeleton, useToast } from '../components/ui';
import { adminApi } from '../lib/api';

export const RolesPage: React.FC = () => {
  const { showToast } = useToast();
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [permissions, setPermissions] = useState<PermissionDefinition[]>([]);
  const [selectedRole, setSelectedRole] = useState<AccountRole | null>(null);
  const [draftPerms, setDraftPerms] = useState<PermissionKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [rolesRes, permsRes] = await Promise.all([
        adminApi.admin.listRoles(),
        adminApi.roles.listPermissions(),
      ]);
      setRoles(rolesRes.data);
      setPermissions(permsRes.data);
      if (rolesRes.data.length > 0 && !selectedRole) {
        setSelectedRole(rolesRes.data[0].key);
        setDraftPerms(rolesRes.data[0].permissions);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const activeRoleObj = roles.find((r) => r.key === selectedRole) ?? null;

  const selectRole = (role: RoleDefinition) => {
    setSelectedRole(role.key);
    setDraftPerms(role.permissions);
    setFeedback(null);
  };

  const togglePermission = (perm: PermissionKey) => {
    setDraftPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  };

  const handleSave = async () => {
    if (!activeRoleObj || draftPerms.length === 0) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await adminApi.admin.updateRolePermissions(activeRoleObj.key, draftPerms);
      setRoles((prev) => prev.map((r) => (r.key === res.data.key ? res.data : r)));
      setFeedback(`Permissions updated for ${res.data.name}`);
      showToast('RBAC Updated', `Permissions updated for ${res.data.name}`, 'success');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update permissions');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-[#172033] dark:text-slate-100">
          Role &amp; Permission Management
        </h2>
        <p className="mt-1 text-sm text-[#64748B] dark:text-slate-400">
          Configure backend-enforced RBAC permissions for every FIC VYONEX account role.
        </p>
      </div>

      {loading ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <Skeleton className="h-64 w-full" />
          </Card>
          <Card className="lg:col-span-2">
            <Skeleton className="h-64 w-full" />
          </Card>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card title="Platform Roles" subtitle="Select a role to inspect permissions">
            <div className="space-y-2">
              {roles.map((role) => (
                <button
                  key={role.key}
                  type="button"
                  onClick={() => selectRole(role)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    role.key === selectedRole
                      ? 'border-[#356DF3] bg-[#356DF3]/10'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">{role.name}</span>
                    <Badge variant={role.isAdminRole ? 'violet' : 'blue'}>
                      {role.permissions.length} perms
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {role.description}
                  </p>
                </button>
              ))}
            </div>
          </Card>

          <Card
            className="lg:col-span-2"
            title={activeRoleObj ? `${activeRoleObj.name} Permissions` : 'Select a Role'}
            subtitle={activeRoleObj?.key}
            action={
              activeRoleObj && (
                <Button
                  size="sm"
                  isLoading={saving}
                  onClick={handleSave}
                  leftIcon={<Save className="h-3.5 w-3.5" />}
                >
                  Save Permissions
                </Button>
              )
            }
          >
            {feedback && (
              <div className="mb-4 rounded-xl bg-[#356DF3]/10 px-3.5 py-2.5 text-xs font-medium text-[#356DF3]">
                {feedback}
              </div>
            )}

            <div className="grid gap-2.5 sm:grid-cols-2">
              {permissions.map((perm) => {
                const checked = draftPerms.includes(perm.key);
                return (
                  <label
                    key={perm.key}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                      checked
                        ? 'border-[#356DF3]/60 bg-[#356DF3]/5'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePermission(perm.key)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#356DF3]"
                    />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <Shield className="h-3 w-3 text-[#356DF3]" />
                        <span className="text-xs font-semibold">{perm.key}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {perm.description}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
};
