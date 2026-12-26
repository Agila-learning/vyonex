import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  RefreshCw,
  Save,
  Settings,
  ShieldOff,
  Trash2,
} from 'lucide-react';
import {
  AdminProjectAnalyticsSummary,
  COMPENSATION_LABELS,
  PROJECT_STATUSES,
  ProjectItem,
  ProjectPlatformConfig,
  ProjectReportItem,
  ProjectStatus,
} from '@vyonex/shared-types';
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
} from '../components/ui';
import { adminApi } from '../lib/api';

const STATUS_BADGE: Record<ProjectStatus, 'success' | 'warning' | 'danger' | 'neutral' | 'blue'> = {
  DRAFT: 'neutral',
  PUBLISHED: 'success',
  IN_PROGRESS: 'blue',
  PAUSED: 'warning',
  COMPLETED: 'success',
  ARCHIVED: 'neutral',
  REMOVED: 'danger',
};

export const ProjectsManagementPage: React.FC = () => {
  const [tab, setTab] = useState<'projects' | 'reports' | 'config'>('projects');
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [reports, setReports] = useState<ProjectReportItem[]>([]);
  const [analytics, setAnalytics] = useState<AdminProjectAnalyticsSummary | null>(null);
  const [config, setConfig] = useState<ProjectPlatformConfig | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Inspection / Moderation modal
  const [selectedProject, setSelectedProject] = useState<ProjectItem | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Config draft
  const [categoriesText, setCategoriesText] = useState('');
  const [maxAttach, setMaxAttach] = useState('10');
  const [maxSizeMb, setMaxSizeMb] = useState('15');
  const [requireVerified, setRequireVerified] = useState(false);
  const [configMsg, setConfigMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [analyticsRes, projRes, repRes, cfgRes] = await Promise.all([
        adminApi.admin.getProjectAnalytics(),
        adminApi.admin.listProjects({
          page: 1,
          limit: 30,
          search: search.trim() || undefined,
          status: (statusFilter as ProjectStatus) || undefined,
        }),
        adminApi.admin.listProjectReports(undefined, 1, 30),
        adminApi.admin.getProjectConfig(),
      ]);
      setAnalytics(analyticsRes.data);
      setProjects(projRes.data.items);
      setReports(repRes.data.items);
      setConfig(cfgRes.data);
      setCategoriesText(cfgRes.data.categories.join(', '));
      setMaxAttach(String(cfgRes.data.maxAttachmentsPerProject));
      setMaxSizeMb(String(cfgRes.data.maxAttachmentSizeMb));
      setRequireVerified(cfgRes.data.requireVerifiedToPublish);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load project administration data');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRemoveProject = async () => {
    if (!selectedProject || actionReason.trim().length < 5) {
      setError('Provide a removal reason (min 5 characters)');
      return;
    }
    setSubmitting(true);
    try {
      await adminApi.admin.removeProject(selectedProject.id, actionReason.trim());
      setSelectedProject(null);
      setActionReason('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove project');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSuspendOwnerPrivileges = async () => {
    if (!selectedProject) return;
    setSubmitting(true);
    try {
      await adminApi.admin.setProjectPublishingPrivilege(
        selectedProject.ownerId,
        true,
        actionReason.trim() || 'Suspended via Project Governance',
      );
      setSelectedProject(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to suspend publishing privileges');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolveReport = async (
    reportId: string,
    status: 'DISMISSED' | 'ACTION_TAKEN',
  ) => {
    await adminApi.admin.resolveProjectReport(reportId, status, `Resolved as ${status}`);
    await loadData();
  };

  const handleSaveConfig = async () => {
    if (!config) return;
    setSubmitting(true);
    setConfigMsg(null);
    try {
      const cats = categoriesText
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      const res = await adminApi.admin.updateProjectConfig({
        categories: cats,
        maxAttachmentsPerProject: Number(maxAttach) || 10,
        maxAttachmentSizeMb: Number(maxSizeMb) || 15,
        requireVerifiedToPublish: requireVerified,
      });
      setConfig(res.data);
      setConfigMsg('Project platform settings saved and audited.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save configuration');
    } finally {
      setSubmitting(false);
    }
  };

  const projectColumns: TableColumn<ProjectItem>[] = [
    {
      key: 'title',
      header: 'Project',
      render: (p) => (
        <div className="max-w-xs">
          <p className="truncate font-semibold">{p.title}</p>
          <p className="truncate text-xs text-slate-500">
            {p.category} · {COMPENSATION_LABELS[p.compensationType]} · {p.workMode}
          </p>
        </div>
      ),
    },
    {
      key: 'owner',
      header: 'Owner',
      render: (p) => (
        <div>
          <p className="text-xs font-semibold">{p.owner.fullName}</p>
          <p className="text-[11px] text-slate-500">@{p.owner.username}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (p) => <Badge variant={STATUS_BADGE[p.status]}>{p.status}</Badge>,
    },
    {
      key: 'metrics',
      header: 'Collaboration',
      render: (p) => (
        <span className="text-xs text-slate-500">
          {p.applicantsCount} proposals · {p.membersCount} members · {p.progressPercent}%
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Manage',
      className: 'text-right',
      render: (p) => (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setSelectedProject(p);
            setActionReason('');
          }}
        >
          Inspect
        </Button>
      ),
    },
  ];

  const reportColumns: TableColumn<ProjectReportItem>[] = [
    {
      key: 'project',
      header: 'Project',
      render: (r) => (
        <div>
          <p className="text-xs font-semibold">{r.projectTitle ?? r.projectId}</p>
          <p className="text-[11px] text-slate-500">{r.projectId}</p>
        </div>
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      render: (r) => (
        <div>
          <p className="text-xs font-semibold">{r.reason}</p>
          {r.details && <p className="text-xs text-slate-500">{r.details}</p>}
        </div>
      ),
    },
    {
      key: 'reporter',
      header: 'Reporter',
      render: (r) => <span className="text-xs">{r.reporterEmail ?? r.reporterId}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <Badge variant={r.status === 'OPEN' ? 'warning' : 'success'}>{r.status}</Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Resolve',
      className: 'text-right',
      render: (r) =>
        r.status === 'OPEN' ? (
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleResolveReport(r.id, 'DISMISSED')}
            >
              Dismiss
            </Button>
            <Button size="sm" onClick={() => void handleResolveReport(r.id, 'ACTION_TAKEN')}>
              Action Taken
            </Button>
          </div>
        ) : (
          <span className="text-xs text-slate-400">Closed</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#172033] dark:text-slate-100">
            Project Marketplace Governance
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Monitor business projects, collaboration metrics, reports, and marketplace rules.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={loadData}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          Refresh
        </Button>
      </div>

      {analytics && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <p className="text-xs font-medium text-slate-500">Total Projects</p>
            <p className="mt-1 text-2xl font-bold text-[#14213D] dark:text-slate-100">
              {analytics.totalProjects}
            </p>
          </Card>
          <Card>
            <p className="text-xs font-medium text-slate-500">Active / Published</p>
            <p className="mt-1 text-2xl font-bold text-emerald-600">
              {analytics.publishedProjects + analytics.inProgressProjects}
            </p>
          </Card>
          <Card>
            <p className="text-xs font-medium text-slate-500">Proposals (Accepted)</p>
            <p className="mt-1 text-2xl font-bold text-[#356DF3]">
              {analytics.totalApplications} ({analytics.acceptedApplications})
            </p>
          </Card>
          <Card>
            <p className="text-xs font-medium text-slate-500">Open Project Reports</p>
            <p className="mt-1 text-2xl font-bold text-amber-600">{analytics.openReports}</p>
          </Card>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      <Card>
        <div className="mb-4 flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={tab === 'projects' ? 'primary' : 'outline'}
            onClick={() => setTab('projects')}
            leftIcon={<Briefcase className="h-3.5 w-3.5" />}
          >
            All Projects
          </Button>
          <Button
            size="sm"
            variant={tab === 'reports' ? 'primary' : 'outline'}
            onClick={() => setTab('reports')}
            leftIcon={<AlertTriangle className="h-3.5 w-3.5" />}
          >
            Reported Projects ({reports.filter((r) => r.status === 'OPEN').length})
          </Button>
          <Button
            size="sm"
            variant={tab === 'config' ? 'primary' : 'outline'}
            onClick={() => setTab('config')}
            leftIcon={<Settings className="h-3.5 w-3.5" />}
          >
            Categories & Settings
          </Button>
        </div>

        {tab === 'projects' && (
          <div className="space-y-4">
            <FilterBar
              searchValue={search}
              onSearchChange={setSearch}
              searchPlaceholder="Search projects by title, summary, or category..."
              quickChips={[
                { label: 'All', value: '' },
                { label: 'Published', value: 'PUBLISHED' },
                { label: 'In Progress', value: 'IN_PROGRESS' },
                { label: 'Paused', value: 'PAUSED' },
                { label: 'Completed', value: 'COMPLETED' },
              ]}
              selectedQuickChip={statusFilter}
              onSelectQuickChip={setStatusFilter}
              activeFilterCount={statusFilter ? 1 : 0}
              onClearAll={() => {
                setSearch('');
                setStatusFilter('');
              }}
              onReset={() => setStatusFilter('')}
              advancedFilters={
                <Select
                  label="Project Status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  options={[
                    { label: 'All Statuses', value: '' },
                    ...PROJECT_STATUSES.map((s) => ({ label: s, value: s })),
                  ]}
                />
              }
            />

            {loading ? (
              <div className="space-y-3 py-4">
                {[1, 2, 3].map((n) => (
                  <Skeleton key={n} className="h-12 w-full" />
                ))}
              </div>
            ) : (
              <Table
                columns={projectColumns}
                data={projects}
                rowKey={(p) => p.id}
                emptyState={
                  <EmptyState
                    icon={<Briefcase className="h-5 w-5" />}
                    title="No projects match filter"
                    description="Adjust search keywords or status filters."
                  />
                }
              />
            )}
          </div>
        )}

        {tab === 'reports' && (
          <Table
            columns={reportColumns}
            data={reports}
            rowKey={(r) => r.id}
            emptyState={
              <EmptyState
                icon={<AlertTriangle className="h-5 w-5" />}
                title="No project reports"
                description="User reports on fraudulent or inappropriate projects appear here."
              />
            }
          />
        )}

        {tab === 'config' && (
          <div className="space-y-4">
            {configMsg && (
              <div className="rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-700">
                {configMsg}
              </div>
            )}
            <Input
              label="Configured Project Categories (comma-separated)"
              value={categoriesText}
              onChange={(e) => setCategoriesText(e.target.value)}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Max Attachments Per Project"
                type="number"
                value={maxAttach}
                onChange={(e) => setMaxAttach(e.target.value)}
              />
              <Input
                label="Max Attachment Size (MB)"
                type="number"
                value={maxSizeMb}
                onChange={(e) => setMaxSizeMb(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={requireVerified}
                onChange={(e) => setRequireVerified(e.target.checked)}
              />
              <span>Require verified badge before publishing public projects</span>
            </label>
            <Button
              isLoading={submitting}
              onClick={handleSaveConfig}
              leftIcon={<Save className="h-4 w-4" />}
            >
              Save Marketplace Configuration
            </Button>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(selectedProject)}
        onClose={() => setSelectedProject(null)}
        title={selectedProject?.title ?? 'Project Governance'}
        subtitle={
          selectedProject
            ? `Owner: ${selectedProject.owner.fullName} · Status: ${selectedProject.status}`
            : undefined
        }
        footer={
          selectedProject && (
            <>
              <Button variant="outline" onClick={() => setSelectedProject(null)}>
                Close
              </Button>
              <Button
                variant="outline"
                isLoading={submitting}
                onClick={handleSuspendOwnerPrivileges}
                leftIcon={<ShieldOff className="h-4 w-4" />}
              >
                Suspend Owner Publishing
              </Button>
              {selectedProject.status !== 'REMOVED' && (
                <Button
                  variant="danger"
                  isLoading={submitting}
                  onClick={handleRemoveProject}
                  leftIcon={<Trash2 className="h-4 w-4" />}
                >
                  Remove Project
                </Button>
              )}
            </>
          )
        }
      >
        {selectedProject && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {selectedProject.detailedDescription}
            </p>
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="blue">{selectedProject.category}</Badge>
              <Badge variant="cyan">{selectedProject.workMode}</Badge>
              {selectedProject.requiredSkills.map((s) => (
                <Badge key={s} variant="neutral">
                  {s}
                </Badge>
              ))}
            </div>
            <Input
              label="Moderation / Suspension Reason"
              placeholder="Explain policy violation or fraud indicator..."
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
            />
          </div>
        )}
      </Modal>
    </div>
  );
};
