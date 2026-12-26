import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Search, ShieldCheck, UserCog } from 'lucide-react';
import {
  ACCOUNT_ROLES,
  AccountRole,
  AccountStatus,
  PaginationMeta,
  UserProfile,
} from '@vyonex/shared-types';
import { getRoleLabel } from '@vyonex/shared-utils';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FilterBar,
  Input,
  Modal,
  Select,
  Skeleton,
  Table,
  TableColumn,
  useToast,
} from '../components/ui';
import { adminApi } from '../lib/api';

const STATUS_BADGE: Record<AccountStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  ACTIVE: 'success',
  SUSPENDED: 'warning',
  BLOCKED: 'danger',
  PENDING_VERIFICATION: 'neutral',
};

export const UsersPage: React.FC = () => {
  const { showToast } = useToast();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editStatus, setEditStatus] = useState<AccountStatus>('ACTIVE');
  const [editVerified, setEditVerified] = useState(false);
  const [editRoles, setEditRoles] = useState<AccountRole[]>([]);
  const [editReason, setEditReason] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchUsers = useCallback(
    async (page = 1) => {
      setLoading(true);
      setError(null);
      try {
        const res = await adminApi.admin.listUsers({
          page,
          limit: 15,
          search: search.trim() || undefined,
          role: (roleFilter as AccountRole) || undefined,
          status: (statusFilter as AccountStatus) || undefined,
        });
        setUsers(res.data.items);
        setPagination(res.data.pagination);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to fetch users');
      } finally {
        setLoading(false);
      }
    },
    [search, roleFilter, statusFilter],
  );

  useEffect(() => {
    void fetchUsers(1);
  }, [fetchUsers]);

  const openEditModal = (user: UserProfile) => {
    setEditingUser(user);
    setEditStatus(user.status);
    setEditVerified(user.isVerified);
    setEditRoles(user.roles);
    setEditReason('');
  };

  const toggleRoleInModal = (role: AccountRole) => {
    setEditRoles((prev) => {
      if (prev.includes(role)) {
        if (prev.length === 1) return prev;
        return prev.filter((r) => r !== role);
      }
      return [...prev, role];
    });
  };

  const handleSaveUser = async () => {
    if (!editingUser) return;
    setSaving(true);
    try {
      await adminApi.admin.updateUser(editingUser.id, {
        status: editStatus,
        isVerified: editVerified,
        roles: editRoles,
        reason: editReason.trim() || undefined,
      });
      setEditingUser(null);
      showToast('User Updated', `${editingUser.fullName} permissions and status saved.`, 'success');
      await fetchUsers(pagination.page);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user');
    } finally {
      setSaving(false);
    }
  };

  const columns: TableColumn<UserProfile>[] = [
    {
      key: 'user',
      header: 'User',
      render: (u) => (
        <div>
          <div className="flex items-center gap-1.5 font-semibold text-[#172033] dark:text-slate-100">
            <span>{u.fullName}</span>
            {u.isVerified && <CheckCircle2 className="h-3.5 w-3.5 text-[#356DF3]" />}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'roles',
      header: 'Roles',
      render: (u) => (
        <div className="flex flex-wrap gap-1">
          {u.roles.map((r) => (
            <Badge
              key={r}
              variant={r === 'SUPER_ADMIN' ? 'violet' : r === u.activeRole ? 'blue' : 'neutral'}
            >
              {getRoleLabel(r)}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) => <Badge variant={STATUS_BADGE[u.status]}>{u.status}</Badge>,
    },
    {
      key: 'joined',
      header: 'Joined',
      render: (u) => (
        <span className="text-xs text-slate-500">
          {new Date(u.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      className: 'text-right',
      render: (u) => (
        <Button
          variant="outline"
          size="sm"
          onClick={() => openEditModal(u)}
          leftIcon={<UserCog className="h-3.5 w-3.5" />}
        >
          Manage
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-[#172033] dark:text-slate-100">User Management</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Search, verify, manage multi-role assignments, and moderate user statuses.
        </p>
      </div>

      <FilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by full name, email, or business..."
        quickChips={[
          { label: 'All Statuses', value: '' },
          { label: 'Active', value: 'ACTIVE' },
          { label: 'Pending', value: 'PENDING_VERIFICATION' },
          { label: 'Suspended', value: 'SUSPENDED' },
          { label: 'Blocked', value: 'BLOCKED' },
        ]}
        selectedQuickChip={statusFilter}
        onSelectQuickChip={setStatusFilter}
        activeFilterCount={(roleFilter ? 1 : 0) + (statusFilter ? 1 : 0)}
        onClearAll={() => {
          setSearch('');
          setRoleFilter('');
          setStatusFilter('');
        }}
        onReset={() => {
          setRoleFilter('');
          setStatusFilter('');
        }}
        advancedFilters={
          <Select
            label="Filter by Role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            options={[
              { label: 'All Roles', value: '' },
              ...Object.values(ACCOUNT_ROLES).map((r) => ({
                label: getRoleLabel(r),
                value: r,
              })),
            ]}
          />
        }
      />

      <Card>
        {error && (
          <div className="mb-4 rounded-xl bg-[#FEF2F2] p-3 text-xs font-medium text-[#DC2626] dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-3 py-4">
            {[1, 2, 3, 4].map((n) => (
              <Skeleton key={n} className="h-12 w-full" />
            ))}
          </div>
        ) : (
          <Table
            columns={columns}
            data={users}
            rowKey={(u) => u.id}
            emptyState={
              <EmptyState
                icon={<Search className="h-5 w-5" />}
                title="No matching users found"
                description="Adjust your search term or role/status filters."
              />
            }
          />
        )}

        <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} users)
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page <= 1}
              onClick={() => void fetchUsers(pagination.page - 1)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => void fetchUsers(pagination.page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </Card>

      <Modal
        open={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        title={`Manage User: ${editingUser?.fullName ?? ''}`}
        subtitle={editingUser?.email}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditingUser(null)}>
              Cancel
            </Button>
            <Button isLoading={saving} onClick={handleSaveUser}>
              Save Changes
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="Account Status"
            value={editStatus}
            onChange={(e) => setEditStatus(e.target.value as AccountStatus)}
            options={[
              { label: 'Active', value: 'ACTIVE' },
              { label: 'Suspended', value: 'SUSPENDED' },
              { label: 'Blocked', value: 'BLOCKED' },
              { label: 'Pending Verification', value: 'PENDING_VERIFICATION' },
            ]}
          />

          <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
            <input
              type="checkbox"
              checked={editVerified}
              onChange={(e) => setEditVerified(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#356DF3]"
            />
            <ShieldCheck className="h-4 w-4 text-[#356DF3]" />
            <span>Verified Business / Creator Badge</span>
          </label>

          <div>
            <p className="mb-2 text-sm font-medium">Assigned Roles</p>
            <div className="grid grid-cols-2 gap-2">
              {Object.values(ACCOUNT_ROLES).map((role) => {
                const selected = editRoles.includes(role);
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => toggleRoleInModal(role)}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                      selected
                        ? 'border-[#356DF3] bg-[#356DF3]/10 text-[#356DF3]'
                        : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {getRoleLabel(role)}
                  </button>
                );
              })}
            </div>
          </div>

          <Input
            label="Audit Reason (Optional)"
            placeholder="Reason recorded in adminAuditLogs"
            value={editReason}
            onChange={(e) => setEditReason(e.target.value)}
          />
        </div>
      </Modal>
    </div>
  );
};
