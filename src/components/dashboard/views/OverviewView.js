// Home of the dashboard: the numbers that matter, the latest jobs and the next steps.
import React from 'react';
import { MAX_PAGE_LIMIT, credits, endpoints, formatCredits, jobs, servers } from '../../../services';
import { useAsync } from '../../../hooks/useAsync';
import { formatDate, shortId } from '../../../utils/format';
import { EmptyState, Message, ProgressBar, Skeleton, StatCard, StatusText, errorText } from '../../ui';
import { useDashboard } from '../DashboardContext';
import { StorageSummaryBar } from '../StorageSummaryBar';

const RECENT_JOBS = 6;
const total = (page) => page?.total_count ?? 0;

/** Every summary call on its own: one failing endpoint does not hide the others. */
async function loadOverview() {
    const settle = (promise) => promise.catch(() => null);
    const [nodes, running, queued, recent, balance, serving] = await Promise.all([
        settle(servers.list({ page: 1, limit: MAX_PAGE_LIMIT })), // no status filter on /servers: counted here
        settle(jobs.list({ page: 1, limit: 1, status: 'RUNNING' })),
        settle(jobs.list({ page: 1, limit: 1, status: 'PENDING' })),
        jobs.list({ page: 1, limit: RECENT_JOBS }),
        settle(credits.summary()),
        settle(endpoints.list({ page: 1, limit: 1 })),
    ]);
    const online = (nodes?.items || []).filter((node) => node.status === 'ONLINE').length;
    return { nodes, online, running, queued, recent: recent.items, balance, serving };
}

const QUICK_ACTIONS = [
    { view: 'servers', icon: 'fa-server', title: 'Register a GPU node', text: 'Get an agent token and bring a machine online.' },
    { view: 'jobs', icon: 'fa-play', title: 'Submit a job', text: 'Render, generate data or run batch inference.' },
    { view: 'serving', icon: 'fa-bolt', title: 'Serve a model', text: 'An endpoint that scales with its queue.' },
    { view: 'projects', icon: 'fa-diagram-project', title: 'Organize projects', text: 'Members, quotas, budgets and secrets.' },
];

function Stats({ data }) {
    const { nodes, online, running, queued, balance, serving } = data;
    return (
        <div className="overview-stats">
            <StatCard label="GPU nodes online" value={`${online} / ${total(nodes)}`} hint="Your own and shared with you" />
            <StatCard label="Running jobs" value={total(running)} hint={`${total(queued)} waiting in the queue`} />
            <StatCard label="Endpoints" value={total(serving)} hint="Inference endpoints you serve" />
            <StatCard
                label="Credits"
                value={balance ? formatCredits(balance.balance) : '-'}
                hint={balance && !balance.billing ? 'Billing is off' : 'GPU-hour credits'}
            />
        </div>
    );
}

function RecentJobs({ items }) {
    const { open } = useDashboard();
    if (!items.length) {
        return (
            <EmptyState
                icon="fa-list-check"
                title="No jobs yet."
                text="Submit your first job: a render, synthetic data or batch inference."
                action={{ label: 'New job', icon: 'fa-plus', onClick: () => open('jobs') }}
            />
        );
    }
    return (
        <div className="table-scroll">
            <table className="data-table">
                <thead>
                    <tr>
                        <th scope="col">Job</th>
                        <th scope="col">Workload</th>
                        <th scope="col">Status</th>
                        <th scope="col">Progress</th>
                        <th scope="col">Created</th>
                    </tr>
                </thead>
                <tbody>
                    {items.map((job) => (
                        <tr key={job.id}>
                            <td>
                                <button type="button" className="link-button" onClick={() => open('jobs', job.id)}>
                                    {shortId(job.id)}
                                </button>
                            </td>
                            <td>{job.workload_type}</td>
                            <td>
                                <StatusText status={job.status} />
                            </td>
                            <td style={{ minWidth: 140 }}>
                                <ProgressBar value={job.progress} />
                            </td>
                            <td>{formatDate(job.created_at)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

const OverviewDashboard = () => {
    const { open } = useDashboard();
    const overview = useAsync(loadOverview, []);

    return (
        <>
            {overview.error ? (
                <Message action={{ label: 'Retry', onClick: overview.reload }}>{errorText(overview.error)}</Message>
            ) : overview.data ? (
                <Stats data={overview.data} />
            ) : (
                <div className="overview-stats">
                    {[1, 2, 3, 4].map((key) => (
                        <div key={key} className="xg-stat">
                            <Skeleton lines={2} />
                        </div>
                    ))}
                </div>
            )}

            <StorageSummaryBar />

            <div className="overview-grid">
                <section className="xg-card">
                    <div className="xg-card__header">
                        <h2 className="xg-card__title">Latest jobs</h2>
                        <button type="button" className="xg-btn xg-btn--ghost xg-btn--sm" onClick={() => open('jobs')}>
                            All jobs <i className="fas fa-arrow-right" aria-hidden="true" />
                        </button>
                    </div>
                    {overview.data ? <RecentJobs items={overview.data.recent} /> : !overview.error && <Skeleton lines={4} />}
                </section>

                <section className="xg-card">
                    <h2 className="xg-card__title">Next steps</h2>
                    <ul className="quick-actions">
                        {QUICK_ACTIONS.map((action) => (
                            <li key={action.view}>
                                <button type="button" className="quick-action" onClick={() => open(action.view)} aria-label={action.title}>
                                    <i className={`fas ${action.icon}`} aria-hidden="true" />
                                    <span>
                                        <strong>{action.title}</strong>
                                        <small>{action.text}</small>
                                    </span>
                                    <i className="fas fa-chevron-right quick-action__chevron" aria-hidden="true" />
                                </button>
                            </li>
                        ))}
                    </ul>
                </section>
            </div>
        </>
    );
};

export default OverviewDashboard;
