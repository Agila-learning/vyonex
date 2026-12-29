import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Filter,
  Flag,
  Inbox,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  AdminLeadAnalyticsSummary,
  AdminLeadSummaryItem,
  LEAD_SOURCES,
  LEAD_SOURCE_LABELS,
  LEAD_STATUSES,
  LeadReportItem,
  LeadSource,
  LeadStatus,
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
  useToast,
} from '../components/ui';
import { adminApi } from '../lib/api';

const STATUS_BADGE: Record<LeadStatus, 'success' | 'warning' | 'danger' | 'neutral' | 'blue'> = {
  NEW: 'blue',
  CONTACTED: 'blue',
  QUALIFIED: 'warning',
  PROPOSAL_SENT: 'warning',
  CONVERTED: 'success',
  LOST: 'danger',
  ON_HOLD: 'neutral',
  SPAM: 'danger',
  ARCHIVED: 'neutral',
};

export const LeadsManagementPage: React.FC = () => {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'leads' | 'reports' | 'analytics'>('leads');
  const [analytics, setAnalytics] = useState<AdminLeadAnalyticsSummary | null>(null);
  const [leads, setLeads] = useState<AdminLeadSummaryItem[]>([]);
  const [reports, setReports] = useState<LeadReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<string>('');
  const [sourceFilter, setSourceFilter] = useState<string>('');
  const [stateFilter, setStateFilter] = useState('');
  const [search, setSearch] = useState('');

  // Audited contact reveal modal
  const [revealTarget, setRevealTarget] = useState<AdminLeadSummaryItem | null>(null);
  const [revealReason, setRevealReason] = useState('');
  const [revealedContact, setRevealedContact] = useState<{
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
  } | null>(null);
  const [revealing, setRevealing] = useState(false);

  // Report resolution modal
  const [reportTarget, setReportTarget] = useState<LeadReportItem | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [markAsSpam, setMarkAsSpam] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aRes, lRes, rRes] = await Promise.all([
        adminApi.admin.getLeadAnalytics(),
        adminApi.admin.listAdminLeads({
          page: 1,
          limit: 30,
          status: (statusFilter as LeadStatus) || undefined,
          source: (sourceFilter as LeadSource) || undefined,
          state: stateFilter.trim() || undefined,
          q: search.trim() || undefined,
        }),
        adminApi.admin.listLeadReports(undefined, 1, 30),
      ]);
      setAnalytics(aRes.data);
      setLeads(lRes.data.items);
      setReports(rRes.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load leads governance data');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, sourceFilter, stateFilter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRevealContact = async () => {
    if (!revealTarget || revealReason.trim().length < 5) {
      showToast('Reason Required', 'Provide an audit reason (min 5 characters)', 'warning');
      return;
    }
    setRevealing(true);
    try {
      const res = await adminApi.admin.revealAdminLeadContact(revealTarget.id, revealReason.trim());
      setRevealedContact(res.data);
      showToast('Audit Logged', 'Customer contact reveal recorded in audit log', 'info');
    } catch (err) {
      showToast('Error', err instanceof Error ? err.message : 'Failed to reveal contact', 'error');
    } finally {
      setRevealing(false);
    }
  };

  const handleResolveReport = async (action: 'REVIEWED' | 'DISMISSED' | 'ACTION_TAKEN') => {
    if (!reportTarget || resolutionNotes.trim().length < 3) {
      showToast('Notes Required', 'Enter resolution notes before saving', 'warning');
      return;
    }
    try {
      await adminApi.admin.resolveLeadReport(reportTarget.id, {
        status: action,
        resolutionNotes: resolutionNotes.trim(),
        markLeadAsSpam: markAsSpam,
      });
      setReportTarget(null);
      setResolutionNotes('');
      setMarkAsSpam(false);
      await load();
      showToast('Report Updated', `Report marked ${action}`, 'success');
    } catch (err) {
      showToast('Error', err instanceof Error ? err.message : 'Failed to resolve report', 'error');
    }
  };

  const columns: TableColumn<AdminLeadSummaryItem>[] = [
    {
      key: 'ref',
      header: 'Reference',
      render: (row) => (
        <div>
          <p className="font-semibold text-[#172033] dark:text-slate-100">{row.referenceNumber}</p>
          <p className="text-xs text-[#64748B] dark:text-slate-400">{row.leadNumber}</p>
        </div>
      ),
    },
    {
      key: 'business',
      header: 'Business',
      render: (row) => (
        <div>
          <p className="font-medium text-[#172033] dark:text-slate-100">{row.businessName}</p>
          <p className="text-xs text-[#64748B] dark:text-slate-400">
            {row.businessCategory || 'General Business'}
          </p>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer (Masked)',
      render: (row) => (
        <div>
          <p className="font-medium text-[#172033] dark:text-slate-100">{row.customerName}</p>
          <p className="text-xs text-[#64748B] dark:text-slate-400">
            {row.maskedPhone}
            {row.maskedEmail ? ` · ${row.maskedEmail}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'source',
      header: 'Source & Location',
      render: (row) => (
        <div>
          <p className="text-xs font-semibold text-[#356DF3] dark:text-blue-400">
            {LEAD_SOURCE_LABELS[row.source]}
          </p>
          <p className="text-xs text-[#64748B] dark:text-slate-400">
            {row.location?.state || 'India'}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          <Badge variant={STATUS_BADGE[row.status]}>{row.status}</Badge>
          {row.spamReportedCount > 0 && (
            <Badge variant="danger">{row.spamReportedCount} Spam</Badge>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Privacy Action',
      render: (row) => (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setRevealTarget(row);
            setRevealReason('');
            setRevealedContact(null);
          }}
        >
          <Eye className="mr-1 h-3.5 w-3.5" /> Audited Reveal
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E5EAF3] bg-gradient-to-r from-[#14213D] to-[#356DF3] p-6 text-white shadow-sm dark:border-slate-700">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#35C9D0]">
            Phase 3 Client Acquisition Governance
          </p>
          <h1 className="mt-1 text-2xl font-bold">
            Client Acquisition &amp; Lead CRM Oversight
          </h1>
          <p className="mt-1 text-sm text-blue-100">
            Privacy-masked enquiry oversight, conversion analytics, audited reveals, and spam moderation
          </p>
        </div>
        <Button
          variant="outline"
          className="border-white/30 bg-white/10 text-white hover:bg-white/20"
          onClick={() => void load()}
        >
          <RefreshCw className="mr-1.5 h-4 w-4" /> Refresh
        </Button>
      </div>

      {error && (
        <Card className="border-red-200 bg-red-50 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </Card>
      )}

      {analytics && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Card className="border-l-4 border-l-[#356DF3]">
            <div className="flex items-center justify-between text-xs font-medium text-[#64748B] dark:text-slate-400">
              <span>Total Enquiries</span>
              <Inbox className="h-4 w-4 text-[#356DF3]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#172033] dark:text-slate-100">
              {analytics.totalLeads}
            </p>
          </Card>
          <Card className="border-l-4 border-l-emerald-500">
            <div className="flex items-center justify-between text-xs font-medium text-[#64748B] dark:text-slate-400">
              <span>Converted Deals</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            </div>
            <p className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {analytics.convertedLeads}
            </p>
          </Card>
          <Card className="border-l-4 border-l-[#8055E8]">
            <div className="flex items-center justify-between text-xs font-medium text-[#64748B] dark:text-slate-400">
              <span>Conversion Rate</span>
              <TrendingUp className="h-4 w-4 text-[#8055E8]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#356DF3] dark:text-blue-400">
              {analytics.overallConversionRatePercent}%
            </p>
          </Card>
          <Card className="border-l-4 border-l-[#35C9D0]">
            <div className="flex items-center justify-between text-xs font-medium text-[#64748B] dark:text-slate-400">
              <span>Active Businesses</span>
              <Users className="h-4 w-4 text-[#35C9D0]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#172033] dark:text-slate-100">
              {analytics.activeBusinessesWithLeads}
            </p>
          </Card>
          <Card className="border-l-4 border-l-amber-500">
            <div className="flex items-center justify-between text-xs font-medium text-[#64748B] dark:text-slate-400">
              <span>Open Spam Reports</span>
              <Flag className="h-4 w-4 text-amber-500" />
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-600 dark:text-amber-400">
              {analytics.openSpamReports}
            </p>
          </Card>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-[#E5EAF3] pb-3 dark:border-slate-800">
        <Button
          variant={tab === 'leads' ? 'primary' : 'outline'}
          onClick={() => setTab('leads')}
        >
          <Filter className="mr-1.5 h-4 w-4" /> Masked Lead Directory ({leads.length})
        </Button>
        <Button
          variant={tab === 'reports' ? 'primary' : 'outline'}
          onClick={() => setTab('reports')}
        >
          <Flag className="mr-1.5 h-4 w-4" /> Spam Reports ({reports.length})
        </Button>
        <Button
          variant={tab === 'analytics' ? 'primary' : 'outline'}
          onClick={() => setTab('analytics')}
        >
          <TrendingUp className="mr-1.5 h-4 w-4" /> Platform Breakdown
        </Button>
      </div>

      {tab === 'leads' && (
        <Card className="space-y-4">
          <FilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search VX-ENQ ref or customer name..."
            quickChips={[
              { label: 'All Statuses', value: '' },
              { label: 'New', value: 'NEW' },
              { label: 'Qualified', value: 'QUALIFIED' },
              { label: 'Converted', value: 'CONVERTED' },
              { label: 'Spam', value: 'SPAM' },
            ]}
            selectedQuickChip={statusFilter}
            onSelectQuickChip={setStatusFilter}
            activeFilterCount={(statusFilter ? 1 : 0) + (sourceFilter ? 1 : 0) + (stateFilter ? 1 : 0)}
            onClearAll={() => {
              setSearch('');
              setStatusFilter('');
              setSourceFilter('');
              setStateFilter('');
            }}
            onReset={() => {
              setStatusFilter('');
              setSourceFilter('');
              setStateFilter('');
            }}
            advancedFilters={
              <div className="grid gap-3 sm:grid-cols-3">
                <Select
                  label="Lead Status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  options={[
                    { label: 'All Statuses', value: '' },
                    ...LEAD_STATUSES.map((s) => ({ label: s, value: s })),
                  ]}
                />
                <Select
                  label="Lead Source"
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  options={[
                    { label: 'All Sources', value: '' },
                    ...LEAD_SOURCES.map((s) => ({ label: LEAD_SOURCE_LABELS[s], value: s })),
                  ]}
                />
                <Input
                  label="Indian State"
                  placeholder="e.g., Tamil Nadu"
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                />
              </div>
            }
          />

          {loading ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <Table
              data={leads}
              columns={columns}
              rowKey={(r) => r.id}
              emptyState={
                <EmptyState
                  title="No matching enquiries"
                  description="Adjust your filters to inspect enquiries across FIC VYONEX businesses."
                />
              }
            />
          )}
        </Card>
      )}

      {tab === 'reports' && (
        <Card className="space-y-3">
          {reports.length === 0 ? (
            <EmptyState
              title="No spam reports"
              description="Reported customer enquiries will appear here for moderation review."
            />
          ) : (
            reports.map((rep) => (
              <div
                key={rep.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5EAF3] p-4 dark:border-slate-700"
              >
                <div>
                  <p className="font-semibold text-[#172033] dark:text-slate-100">
                    {rep.leadReference || rep.leadId} — {rep.reason}
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-slate-400">
                    {rep.details || 'No additional notes'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={rep.status === 'OPEN' ? 'warning' : 'neutral'}>
                    {rep.status}
                  </Badge>
                  {rep.status === 'OPEN' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setReportTarget(rep);
                        setResolutionNotes('');
                        setMarkAsSpam(false);
                      }}
                    >
                      Review
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </Card>
      )}

      {tab === 'analytics' && analytics && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="space-y-3">
            <h2 className="font-bold text-[#172033] dark:text-slate-100">Leads by Source</h2>
            {analytics.bySource.map((s) => (
              <div key={s.source} className="flex items-center justify-between text-sm">
                <span className="text-[#172033] dark:text-slate-200">{LEAD_SOURCE_LABELS[s.source]}</span>
                <span className="font-semibold text-[#356DF3] dark:text-blue-400">
                  {s.count} total · {s.converted} won
                </span>
              </div>
            ))}
          </Card>

          <Card className="space-y-3">
            <h2 className="font-bold text-[#172033] dark:text-slate-100">Top Categories &amp; Indian States</h2>
            {analytics.byCategory.slice(0, 6).map((c) => (
              <div key={c.category} className="flex items-center justify-between text-sm">
                <span className="text-[#172033] dark:text-slate-200">{c.category}</span>
                <span className="text-[#64748B] dark:text-slate-400">
                  {c.count} ({c.converted} converted)
                </span>
              </div>
            ))}
            <hr className="border-[#E5EAF3] dark:border-slate-700" />
            {analytics.byState.slice(0, 6).map((st) => (
              <div key={st.state} className="flex items-center justify-between text-sm">
                <span className="text-[#172033] dark:text-slate-200">{st.state}</span>
                <span className="font-medium text-[#172033] dark:text-slate-100">{st.count}</span>
              </div>
            ))}
          </Card>
        </div>
      )}

      <Modal
        open={Boolean(revealTarget)}
        onClose={() => setRevealTarget(null)}
        title="Audited Customer Contact Reveal"
      >
        {revealTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Contact details remain masked by default. Revealing private customer details records an immutable entry in the Super Admin audit log.
              </span>
            </div>
            <Input
              label="Audit Reason (min 5 chars)"
              value={revealReason}
              onChange={(e) => setRevealReason(e.target.value)}
              placeholder="e.g., Investigating spam complaint VX-ENQ..."
            />
            {revealedContact ? (
              <Card className="space-y-1 bg-slate-50 text-sm dark:bg-slate-800">
                <p className="font-bold text-[#172033] dark:text-slate-100">{revealedContact.customerName}</p>
                <p className="dark:text-slate-200">Phone: {revealedContact.customerPhone}</p>
                {revealedContact.customerEmail && (
                  <p className="dark:text-slate-200">Email: {revealedContact.customerEmail}</p>
                )}
              </Card>
            ) : (
              <Button onClick={() => void handleRevealContact()} isLoading={revealing}>
                Reveal Private Contact (Log Audit)
              </Button>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        title="Resolve Lead Spam Report"
      >
        {reportTarget && (
          <div className="space-y-4">
            <Input
              label="Resolution Notes"
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
              placeholder="Document review decision..."
            />
            <label className="flex items-center gap-2 text-sm text-[#172033] dark:text-slate-200">
              <input
                type="checkbox"
                checked={markAsSpam}
                onChange={(e) => setMarkAsSpam(e.target.checked)}
              />
              Mark underlying lead as SPAM
            </label>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void handleResolveReport('ACTION_TAKEN')}>
                Action Taken
              </Button>
              <Button variant="outline" onClick={() => void handleResolveReport('DISMISSED')}>
                Dismiss Report
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
