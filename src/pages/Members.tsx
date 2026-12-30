import { pluralize } from '@/lib/utils';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Archive, ArchiveRestore, Eye, MoreHorizontal, Pencil, ScanLine, UserPlus, Users } from 'lucide-react';
import { useGym } from '@/lib/store';
import { effectiveStatus } from '@/lib/logic';
import type { EffectiveStatus, Member } from '@/lib/types';
import { EmptyState, PageHeader, Pagination, SearchInput, Tabs, Td, Th } from '@/components/ui/data';
import { Avatar, Button, Card, Select } from '@/components/ui/primitives';
import { Dropdown, useConfirm } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { ExpiryText, MemberFormModal, StatusBadge, fmtDay } from '@/components/gym';

type Filter = 'all' | EffectiveStatus;
const PAGE = 12;

export default function Members() {
  const { data, archiveMember, restoreMember, checkIn } = useGym();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>((params.get('status') as Filter) || 'all');
  const [plan, setPlan] = useState('all');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ key: 'name' | 'expiry' | 'joined'; dir: 'asc' | 'desc' }>({ key: 'name', dir: 'asc' });
  const [editing, setEditing] = useState<Member | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  useEffect(() => {
    if (params.get('new') === '1') {
      setEditing(null);
      setFormOpen(true);
      params.delete('new');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);
  useEffect(() => {
    setPage(1);
  }, [q, filter, plan]);

  const withStatus = useMemo(() => data.members.map((m) => ({ m, s: effectiveStatus(m) })), [data.members]);
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: 0, active: 0, expiring: 0, expired: 0, inactive: 0, archived: 0 };
    for (const { s } of withStatus) {
      c[s]++;
      if (s !== 'archived') c.all++;
    }
    return c;
  }, [withStatus]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = withStatus.filter(({ m, s }) => {
      if (filter === 'all' ? s === 'archived' : s !== filter) return false;
      if (plan !== 'all' && m.plan_id !== plan) return false;
      if (!needle) return true;
      return m.full_name.toLowerCase().includes(needle) || m.email.toLowerCase().includes(needle) || m.phone.replace(/\s/g, '').includes(needle.replace(/\s/g, ''));
    });
    const dir = sort.dir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (sort.key === 'name') return a.m.full_name.localeCompare(b.m.full_name) * dir;
      if (sort.key === 'expiry') return a.m.expiry_date.localeCompare(b.m.expiry_date) * dir;
      return a.m.join_date.localeCompare(b.m.join_date) * dir;
    });
    return list;
  }, [withStatus, q, filter, plan, sort]);

  const pageRows = rows.slice((page - 1) * PAGE, page * PAGE);
  const planName = (id: string | null) => data.plans.find((p) => p.id === id)?.name ?? '—';
  const toggleSort = (key: typeof sort.key) => setSort((s) => ({ key, dir: s.key === key && s.dir === 'asc' ? 'desc' : 'asc' }));

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div>
      <PageHeader
        title="Members"
        description={`${pluralize(counts.all, 'member')} · ${counts.active + counts.expiring} with an active membership`}
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <UserPlus className="h-4 w-4" /> Add member
          </Button>
        }
      />
      <Card>
        <Tabs<Filter>
          className="px-4"
          value={filter}
          onChange={setFilter}
          tabs={[
            { value: 'all', label: 'All', count: counts.all },
            { value: 'active', label: 'Active', count: counts.active },
            { value: 'expiring', label: 'Expiring', count: counts.expiring },
            { value: 'expired', label: 'Expired', count: counts.expired },
            { value: 'inactive', label: 'Inactive', count: counts.inactive },
            { value: 'archived', label: 'Archived', count: counts.archived },
          ]}
        />
        <div className="flex flex-col gap-2 p-4 sm:flex-row">
          <SearchInput value={q} onChange={setQ} placeholder="Search by name, email or phone" className="sm:max-w-sm sm:flex-1" />
          <Select value={plan} onChange={(e) => setPlan(e.target.value)} className="h-9 sm:w-48" aria-label="Filter by plan">
            <option value="all">All plans</option>
            {data.plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            icon={<Users />}
            title={q || plan !== 'all' ? 'No members match your filters' : filter === 'archived' ? 'No archived members' : 'No members here yet'}
            description={q || plan !== 'all' ? 'Try a different search or clear the filters.' : 'Add a member to get started.'}
            action={
              q || plan !== 'all' ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQ('');
                    setPlan('all');
                  }}
                >
                  Clear filters
                </Button>
              ) : undefined
            }
            className="pb-10"
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px]" data-testid="members-table">
                <thead>
                  <tr>
                    <Th onClick={() => toggleSort('name')} sorted={sort.key === 'name' && sort.dir}>
                      Member
                    </Th>
                    <Th>Phone</Th>
                    <Th>Plan</Th>
                    <Th onClick={() => toggleSort('joined')} sorted={sort.key === 'joined' && sort.dir}>
                      Joined
                    </Th>
                    <Th onClick={() => toggleSort('expiry')} sorted={sort.key === 'expiry' && sort.dir}>
                      Expires
                    </Th>
                    <Th>Status</Th>
                    <Th className="w-12">
                      <span className="sr-only">Actions</span>
                    </Th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map(({ m, s }) => (
                    <tr key={m.id} className="cursor-pointer transition-colors hover:bg-[#fafafb]" onClick={() => navigate(`/app/members/${m.id}`)}>
                      <Td>
                        <div className="flex items-center gap-3">
                          <Avatar name={m.full_name} size={34} />
                          <div className="min-w-0">
                            <div className="truncate font-medium text-ink">{m.full_name}</div>
                            <div className="truncate text-[12px] text-ink-muted">{m.email}</div>
                          </div>
                        </div>
                      </Td>
                      <Td className="whitespace-nowrap tabular">{m.phone || '—'}</Td>
                      <Td>{planName(m.plan_id)}</Td>
                      <Td className="whitespace-nowrap">{fmtDay(m.join_date)}</Td>
                      <Td className="whitespace-nowrap">
                        <ExpiryText m={m} />
                      </Td>
                      <Td>
                        <StatusBadge status={s} />
                      </Td>
                      <Td>
                        <div onClick={(e) => e.stopPropagation()}>
                          <Dropdown
                            trigger={({ toggle }) => (
                              <Button variant="ghost" size="icon-sm" onClick={toggle} aria-label={`Actions for ${m.full_name}`}>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            )}
                            items={[
                              { label: 'View profile', icon: <Eye />, onClick: () => navigate(`/app/members/${m.id}`) },
                              {
                                label: 'Edit',
                                icon: <Pencil />,
                                onClick: () => {
                                  setEditing(m);
                                  setFormOpen(true);
                                },
                              },
                              ...(s === 'active' || s === 'expiring' ? [{ label: 'Check in now', icon: <ScanLine />, onClick: () => run(() => checkIn(m.id), `${m.full_name} checked in`) }] : []),
                              { divider: true, label: '' },
                              m.status === 'archived'
                                ? { label: 'Restore', icon: <ArchiveRestore />, onClick: () => run(() => restoreMember(m.id), `${m.full_name} restored`) }
                                : {
                                    label: 'Archive',
                                    icon: <Archive />,
                                    danger: true,
                                    onClick: async () => {
                                      if (await confirm({ title: `Archive ${m.full_name}?`, description: 'Archived members are hidden from lists and cannot check in. Their payment and attendance history is kept, and you can restore them any time.', confirmLabel: 'Archive', tone: 'danger' }))
                                        run(() => archiveMember(m.id), `${m.full_name} archived`);
                                    },
                                  },
                            ]}
                          />
                        </div>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} pageSize={PAGE} total={rows.length} onPage={setPage} />
          </>
        )}
      </Card>
      <MemberFormModal open={formOpen} onClose={() => setFormOpen(false)} member={editing} />
    </div>
  );
}
