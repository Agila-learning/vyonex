import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  CheckCircle2,
  Edit3,
  FileText,
  MapPin,
  Plus,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  BusinessCategoryItem,
  BusinessVerificationStatus,
  IndiaEligibilityStatus,
  IndiaLocationItem,
  PlatformPoliciesConfig,
  UserProfile,
} from '@vyonex/shared-types';
import { formatLocation } from '@vyonex/shared-utils';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Select,
  Skeleton,
  Table,
  TableColumn,
  useToast,
} from '../components/ui';
import { adminApi } from '../lib/api';

type PlatformTab = 'categories' | 'locations' | 'verification' | 'policies';

export const BusinessPlatformPage: React.FC = () => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<PlatformTab>('categories');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [categories, setCategories] = useState<BusinessCategoryItem[]>([]);
  const [catSearch, setCatSearch] = useState('');
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<BusinessCategoryItem | null>(null);
  const [catName, setCatName] = useState('');
  const [catDescription, setCatDescription] = useState('');
  const [catSubcategories, setCatSubcategories] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  const [locations, setLocations] = useState<IndiaLocationItem[]>([]);
  const [locSearch, setLocSearch] = useState('');
  const [editingLoc, setEditingLoc] = useState<IndiaLocationItem | null>(null);
  const [locDistrictsText, setLocDistrictsText] = useState('');
  const [locCitiesText, setLocCitiesText] = useState('');
  const [locActive, setLocActive] = useState(true);
  const [savingLoc, setSavingLoc] = useState(false);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [verifyingUser, setVerifyingUser] = useState<UserProfile | null>(null);
  const [verifyStatus, setVerifyStatus] = useState<BusinessVerificationStatus>('VERIFIED');
  const [verifyEligibility, setVerifyEligibility] = useState<IndiaEligibilityStatus>('ELIGIBLE');
  const [verifyNotes, setVerifyNotes] = useState('');
  const [savingVerify, setSavingVerify] = useState(false);

  const [policies, setPolicies] = useState<PlatformPoliciesConfig | null>(null);
  const [savingPolicies, setSavingPolicies] = useState(false);

  const loadTab = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (activeTab === 'categories') {
        const res = await adminApi.admin.listBusinessCategories(catSearch.trim() || undefined);
        setCategories(res.data);
      } else if (activeTab === 'locations') {
        const res = await adminApi.admin.listIndiaLocations(locSearch.trim() || undefined);
        setLocations(res.data);
      } else if (activeTab === 'verification') {
        const res = await adminApi.admin.listUsers({
          page: 1,
          limit: 30,
          search: userSearch.trim() || undefined,
        });
        setUsers(res.data.items);
      } else if (activeTab === 'policies') {
        const res = await adminApi.admin.getPlatformPolicies();
        setPolicies(res.data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load platform setup data');
    } finally {
      setLoading(false);
    }
  }, [activeTab, catSearch, locSearch, userSearch]);

  useEffect(() => {
    void loadTab();
  }, [loadTab]);

  const openCategoryModal = (cat?: BusinessCategoryItem) => {
    setEditingCat(cat ?? null);
    setCatName(cat?.name ?? '');
    setCatDescription(cat?.description ?? '');
    setCatSubcategories((cat?.subcategories ?? []).join(', '));
    setCatModalOpen(true);
  };

  const saveCategory = async () => {
    if (!catName.trim()) return;
    setSavingCat(true);
    try {
      const subs = catSubcategories
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (editingCat) {
        await adminApi.admin.updateBusinessCategory(editingCat.id, {
          name: catName.trim(),
          description: catDescription.trim() || undefined,
          subcategories: subs,
        });
        showToast('Category Updated', `${catName.trim()} saved.`, 'success');
      } else {
        await adminApi.admin.createBusinessCategory({
          name: catName.trim(),
          description: catDescription.trim() || undefined,
          subcategories: subs,
        });
        showToast('Category Created', `${catName.trim()} added to catalog.`, 'success');
      }
      setCatModalOpen(false);
      await loadTab();
    } catch (err) {
      showToast('Save Failed', err instanceof Error ? err.message : 'Unable to save category', 'error');
    } finally {
      setSavingCat(false);
    }
  };

  const toggleCategoryActive = async (cat: BusinessCategoryItem) => {
    try {
      await adminApi.admin.updateBusinessCategory(cat.id, { isActive: !cat.isActive });
      showToast(
        cat.isActive ? 'Category Disabled' : 'Category Enabled',
        `${cat.name} visibility updated.`,
        'success',
      );
      await loadTab();
    } catch (err) {
      showToast('Update Failed', err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  const moveCategory = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= categories.length) return;
    const next = [...categories];
    const [removed] = next.splice(index, 1);
    next.splice(target, 0, removed);
    setCategories(next);
    try {
      await adminApi.admin.reorderBusinessCategories(next.map((c) => c.id));
      showToast('Order Updated', 'Category sort order saved.', 'success');
      await loadTab();
    } catch (err) {
      showToast('Reorder Failed', err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  const openLocationModal = (loc: IndiaLocationItem) => {
    setEditingLoc(loc);
    setLocDistrictsText(loc.districts.join(', '));
    setLocCitiesText(loc.majorCities.join(', '));
    setLocActive(loc.isActive);
  };

  const saveLocation = async () => {
    if (!editingLoc) return;
    setSavingLoc(true);
    try {
      await adminApi.admin.updateIndiaLocation(editingLoc.id, {
        districts: locDistrictsText.split(',').map((s) => s.trim()).filter(Boolean),
        majorCities: locCitiesText.split(',').map((s) => s.trim()).filter(Boolean),
        isActive: locActive,
      });
      showToast('Location Updated', `${editingLoc.name} updated.`, 'success');
      setEditingLoc(null);
      await loadTab();
    } catch (err) {
      showToast('Save Failed', err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setSavingLoc(false);
    }
  };

  const openVerifyModal = (user: UserProfile) => {
    setVerifyingUser(user);
    setVerifyStatus(user.isVerified ? 'VERIFIED' : 'PENDING');
    setVerifyEligibility(user.indiaEligibilityStatus ?? 'ELIGIBLE');
    setVerifyNotes('');
  };

  const submitVerify = async () => {
    if (!verifyingUser) return;
    setSavingVerify(true);
    try {
      await adminApi.admin.verifyBusinessProfile(verifyingUser.id, {
        status: verifyStatus,
        indiaEligibilityStatus: verifyEligibility,
        notes: verifyNotes.trim() || undefined,
      });
      showToast('Business Reviewed', `Updated status for ${verifyingUser.fullName}.`, 'success');
      setVerifyingUser(null);
      await loadTab();
    } catch (err) {
      showToast('Verification Failed', err instanceof Error ? err.message : 'Error', 'error');
    } finally {
      setSavingVerify(false);
    }
  };

  const savePolicies = async () => {
    if (!policies) return;
    setSavingPolicies(true);
    try {
      const res = await adminApi.admin.updatePlatformPolicies(policies);
      setPolicies(res.data);
      showToast('Policies Saved', 'Platform governance policies updated.', 'success');
    } catch (err) {
      showToast('Save Failed', err instanceof Error ? err.message : 'Unable to save policies', 'error');
    } finally {
      setSavingPolicies(false);
    }
  };

  const categoryColumns: TableColumn<BusinessCategoryItem>[] = [
    {
      key: 'order',
      header: 'Order',
      render: (c) => <Badge variant="neutral">#{c.sortOrder}</Badge>,
    },
    {
      key: 'name',
      header: 'Business Category',
      render: (c) => (
        <div>
          <p className="text-sm font-semibold text-[#172033] dark:text-slate-100">{c.name}</p>
          <p className="text-xs text-slate-500">{c.subcategories.slice(0, 4).join(' · ') || 'No subcategories'}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (c) => (
        <Badge variant={c.isActive ? 'success' : 'warning'}>
          {c.isActive ? 'Active' : 'Disabled'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Manage',
      render: (c) => {
        const idx = categories.findIndex((item) => item.id === c.id);
        return (
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="sm" onClick={() => void moveCategory(idx, -1)} disabled={idx <= 0}>
              <ArrowUp className="h-3.5 w-3.5" />
            </Button>
            <Button variant="outline" size="sm" onClick={() => void moveCategory(idx, 1)} disabled={idx >= categories.length - 1}>
              <ArrowDown className="h-3.5 w-3.5" />
            </Button>
            <Button variant="outline" size="sm" onClick={() => openCategoryModal(c)}>
              <Edit3 className="h-3.5 w-3.5" />
            </Button>
            <Button variant="outline" size="sm" onClick={() => void toggleCategoryActive(c)}>
              {c.isActive ? 'Disable' : 'Enable'}
            </Button>
          </div>
        );
      },
    },
  ];

  const locationColumns: TableColumn<IndiaLocationItem>[] = [
    {
      key: 'code',
      header: 'Code',
      render: (l) => <Badge variant={l.type === 'UNION_TERRITORY' ? 'warning' : 'navy'}>{l.code}</Badge>,
    },
    {
      key: 'name',
      header: 'State / Union Territory',
      render: (l) => (
        <div>
          <p className="text-sm font-semibold text-[#172033] dark:text-slate-100">{l.name}</p>
          <p className="text-xs text-slate-500">
            {l.districts.length} districts · {l.majorCities.slice(0, 4).join(', ')}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Active',
      render: (l) => (
        <Badge variant={l.isActive ? 'success' : 'neutral'}>{l.isActive ? 'Enabled' : 'Disabled'}</Badge>
      ),
    },
    {
      key: 'manage',
      header: 'Edit',
      render: (l) => (
        <Button variant="outline" size="sm" onClick={() => openLocationModal(l)}>
          Edit Districts &amp; Cities
        </Button>
      ),
    },
  ];

  const verificationColumns: TableColumn<UserProfile>[] = [
    {
      key: 'user',
      header: 'Business / Account',
      render: (u) => (
        <div>
          <p className="text-sm font-semibold text-[#172033] dark:text-slate-100">
            {u.businessName || u.fullName}
          </p>
          <p className="text-xs text-slate-500">{u.email} · {formatLocation(u.location)}</p>
        </div>
      ),
    },
    {
      key: 'verified',
      header: 'Status',
      render: (u) => (
        <div className="flex flex-wrap gap-1.5">
          <Badge variant={u.isVerified ? 'success' : 'neutral'}>
            {u.isVerified ? 'Verified Business' : 'Unverified'}
          </Badge>
          {u.indiaEligibilityStatus && (
            <Badge variant={u.indiaEligibilityStatus === 'ELIGIBLE' ? 'navy' : 'warning'}>
              {u.indiaEligibilityStatus}
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: 'review',
      header: 'Review',
      render: (u) => (
        <Button variant="outline" size="sm" onClick={() => openVerifyModal(u)}>
          <ShieldCheck className="mr-1 h-3.5 w-3.5" />
          Review Verification
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-heading text-2xl font-bold text-[#172033] dark:text-slate-100">
            India Platform &amp; Business Setup
          </h2>
          <p className="mt-1 text-sm text-[#64748B] dark:text-slate-400">
            Manage central business categories, Indian States &amp; UTs, business verification, and governance policies.
          </p>
        </div>
        {activeTab === 'categories' && (
          <Button onClick={() => openCategoryModal()} leftIcon={<Plus className="h-4 w-4" />}>
            Add Business Category
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { key: 'categories', label: 'Business Categories', icon: Building2 },
            { key: 'locations', label: 'India Locations', icon: MapPin },
            { key: 'verification', label: 'Business Verification', icon: ShieldCheck },
            { key: 'policies', label: 'Platform Policies', icon: FileText },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                active
                  ? 'bg-[#356DF3] text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl bg-[#FEF2F2] p-3 text-xs font-medium text-[#DC2626]">{error}</div>
      )}

      {activeTab === 'categories' && (
        <Card>
          <div className="mb-4 max-w-md">
            <Input
              placeholder="Search business categories or subcategories..."
              value={catSearch}
              onChange={(e) => setCatSearch(e.target.value)}
            />
          </div>
          {loading ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <Table
              columns={categoryColumns}
              data={categories}
              rowKey={(c) => c.id}
              emptyState={<EmptyState title="No categories found" description="Create a new category." />}
            />
          )}
        </Card>
      )}

      {activeTab === 'locations' && (
        <Card>
          <div className="mb-4 max-w-md">
            <Input
              placeholder="Search Indian State, UT, or code..."
              value={locSearch}
              onChange={(e) => setLocSearch(e.target.value)}
            />
          </div>
          {loading ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <Table
              columns={locationColumns}
              data={locations}
              rowKey={(l) => l.id}
              emptyState={<EmptyState title="No Indian locations found" description="Adjust search." />}
            />
          )}
        </Card>
      )}

      {activeTab === 'verification' && (
        <Card>
          <div className="mb-4 max-w-md">
            <Input
              placeholder="Search accounts by name, email, or business..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
            />
          </div>
          {loading ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <Table
              columns={verificationColumns}
              data={users}
              rowKey={(u) => u.id}
              emptyState={<EmptyState title="No matching accounts" description="Try another query." />}
            />
          )}
        </Card>
      )}

      {activeTab === 'policies' && (
        <Card
          title="Central Business & Legal Disclosure Policies"
          subtitle="Policies marked for qualified Indian legal & tax counsel review are persisted here."
        >
          {loading || !policies ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <Input
                  label="India Eligibility Notice"
                  value={policies.indiaEligibility.restrictedUserNotice}
                  onChange={(e) =>
                    setPolicies({
                      ...policies,
                      indiaEligibility: {
                        ...policies.indiaEligibility,
                        restrictedUserNotice: e.target.value,
                      },
                    })
                  }
                />
                <Input
                  label="Commission Rate (%)"
                  type="number"
                  value={String(policies.projectCommissionDisclosure.defaultRateBps / 100)}
                  onChange={(e) =>
                    setPolicies({
                      ...policies,
                      projectCommissionDisclosure: {
                        ...policies.projectCommissionDisclosure,
                        defaultRateBps: Math.round((Number(e.target.value) || 0) * 100),
                      },
                    })
                  }
                />
                <Input
                  label="Membership Monthly Price (INR)"
                  type="number"
                  value={String(policies.subscriptionDisclosure.monthlyPricePaise / 100)}
                  onChange={(e) =>
                    setPolicies({
                      ...policies,
                      subscriptionDisclosure: {
                        ...policies.subscriptionDisclosure,
                        monthlyPricePaise: Math.round((Number(e.target.value) || 0) * 100),
                      },
                    })
                  }
                />
                <Input
                  label="Free Trial Days"
                  type="number"
                  value={String(policies.subscriptionDisclosure.freeTrialDays)}
                  onChange={(e) =>
                    setPolicies({
                      ...policies,
                      subscriptionDisclosure: {
                        ...policies.subscriptionDisclosure,
                        freeTrialDays: Number(e.target.value) || 0,
                      },
                    })
                  }
                />
              </div>

              <Input
                label="Commission Disclosure Text"
                value={policies.projectCommissionDisclosure.disclosureText}
                onChange={(e) =>
                  setPolicies({
                    ...policies,
                    projectCommissionDisclosure: {
                      ...policies.projectCommissionDisclosure,
                      disclosureText: e.target.value,
                    },
                  })
                }
              />

              <Input
                label="Subscription Disclosure Text"
                value={policies.subscriptionDisclosure.disclosureText}
                onChange={(e) =>
                  setPolicies({
                    ...policies,
                    subscriptionDisclosure: {
                      ...policies.subscriptionDisclosure,
                      disclosureText: e.target.value,
                    },
                  })
                }
              />

              <Input
                label="Reward Points Policy Notes"
                value={policies.rewardPointsPolicy.pointsNonCashNotice}
                onChange={(e) =>
                  setPolicies({
                    ...policies,
                    rewardPointsPolicy: {
                      ...policies.rewardPointsPolicy,
                      pointsNonCashNotice: e.target.value,
                    },
                  })
                }
              />

              <Input
                label="DPDP / Privacy Consent Summary"
                value={policies.dataPrivacyConsent.dpdpConsentSummary}
                onChange={(e) =>
                  setPolicies({
                    ...policies,
                    dataPrivacyConsent: {
                      ...policies.dataPrivacyConsent,
                      dpdpConsentSummary: e.target.value,
                    },
                  })
                }
              />

              <div className="flex justify-end">
                <Button isLoading={savingPolicies} onClick={() => void savePolicies()}>
                  Save Platform Policies
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCat ? `Edit Category: ${editingCat.name}` : 'Add Business Category'}
        footer={
          <>
            <Button variant="outline" onClick={() => setCatModalOpen(false)}>Cancel</Button>
            <Button isLoading={savingCat} onClick={() => void saveCategory()}>Save Category</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label="Category Name" value={catName} onChange={(e) => setCatName(e.target.value)} />
          <Input label="Description" value={catDescription} onChange={(e) => setCatDescription(e.target.value)} />
          <Input
            label="Subcategories (comma-separated)"
            value={catSubcategories}
            onChange={(e) => setCatSubcategories(e.target.value)}
            placeholder="SaaS Products, Cloud Infrastructure, Cybersecurity"
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(editingLoc)}
        onClose={() => setEditingLoc(null)}
        title={`Edit ${editingLoc?.name ?? ''}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditingLoc(null)}>Cancel</Button>
            <Button isLoading={savingLoc} onClick={() => void saveLocation()}>Save Location</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Districts (comma-separated)"
            value={locDistrictsText}
            onChange={(e) => setLocDistrictsText(e.target.value)}
          />
          <Input
            label="Major Cities (comma-separated)"
            value={locCitiesText}
            onChange={(e) => setLocCitiesText(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={locActive}
              onChange={(e) => setLocActive(e.target.checked)}
            />
            <span>Active for Indian business discovery</span>
          </label>
        </div>
      </Modal>

      <Modal
        open={Boolean(verifyingUser)}
        onClose={() => setVerifyingUser(null)}
        title={`Business Verification: ${verifyingUser?.businessName || verifyingUser?.fullName || ''}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setVerifyingUser(null)}>Cancel</Button>
            <Button isLoading={savingVerify} onClick={() => void submitVerify()}>Submit Decision</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select
            label="Business Verification Status"
            value={verifyStatus}
            onChange={(e) => setVerifyStatus(e.target.value as BusinessVerificationStatus)}
            options={[
              { label: 'Verified Indian Business', value: 'VERIFIED' },
              { label: 'Pending Review', value: 'PENDING' },
              { label: 'Rejected', value: 'REJECTED' },
              { label: 'Unverified', value: 'UNVERIFIED' },
            ]}
          />
          <Select
            label="India Eligibility Status"
            value={verifyEligibility}
            onChange={(e) => setVerifyEligibility(e.target.value as IndiaEligibilityStatus)}
            options={[
              { label: 'ELIGIBLE', value: 'ELIGIBLE' },
              { label: 'REVIEW_REQUIRED', value: 'REVIEW_REQUIRED' },
              { label: 'INELIGIBLE', value: 'INELIGIBLE' },
            ]}
          />
          <Input
            label="Review Notes (Recorded in audit log & sent to user)"
            value={verifyNotes}
            onChange={(e) => setVerifyNotes(e.target.value)}
            placeholder="Reason or verification summary"
          />
          <div className="flex items-center gap-2 text-xs text-slate-500">
            {verifyStatus === 'VERIFIED' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <XCircle className="h-4 w-4 text-amber-500" />
            )}
            <span>Never mark unverifiable statutory compliance as certified automatically.</span>
          </div>
        </div>
      </Modal>
    </div>
  );
};
