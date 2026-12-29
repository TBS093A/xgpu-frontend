// The dashboard's navigation and its pages in one table: view key (URL ?view=), icon, label, the
// lead of the page header and the component. Sections group the side navigation.
import OverviewDashboard from './views/OverviewView';
import ServersDashboard from './views/ServersView';
import PoolsDashboard from './views/PoolsView';
import PluginsDashboard from './views/plugins/PluginsView';
import JobsDashboard from './views/jobs/JobsView';
import PipelinesDashboard from './views/pipelines/PipelinesView';
import SweepsDashboard from './views/sweeps/SweepsView';
import ServingDashboard from './views/serving/ServingView';
import ThreeDModelsDashboard from './views/Models3dView';
import RendersDashboard from './views/RendersView';
import AIModelsDashboard from './views/AiModelsView';
import DatasetsDashboard from './views/DatasetsView';
import ExperimentsDashboard from './views/experiments/ExperimentsView';
import ModelRegistryDashboard from './views/experiments/ModelRegistryView';
import OrganizationsDashboard from './views/organizations/OrganizationsView';
import ProjectsDashboard from './views/projects/ProjectsView';
import GroupsDashboard from './views/GroupsView';
import AuditDashboard from './views/AuditView';
import CreditsDashboard from './views/CreditsView';
import UserSettingsDashboard from './views/UserSettingsView';

export const DEFAULT_VIEW = 'overview';

export const MENU = [
    {
        section: 'Home',
        items: [
            {
                view: 'overview',
                icon: 'fa-gauge-high',
                label: 'Overview',
                lead: 'Your nodes, work and credits at a glance.',
                component: OverviewDashboard,
            },
        ],
    },
    {
        section: 'Compute',
        items: [
            {
                view: 'servers',
                icon: 'fa-server',
                label: 'GPU Nodes',
                lead: 'Machines running the xgpu agent: register one, start the agent with its token, share it with others.',
                component: ServersDashboard,
            },
            {
                view: 'pools',
                icon: 'fa-layer-group',
                label: 'Compute Pools',
                lead: 'Named groups of nodes by workload and region, open to everyone or to the users you grant.',
                component: PoolsDashboard,
            },
            {
                view: 'plugins',
                icon: 'fa-plug',
                label: 'Plugins & Ops',
                lead: 'Out-of-process plugins and the operations they offer.',
                component: PluginsDashboard,
            },
        ],
    },
    {
        section: 'Workloads',
        items: [
            {
                view: 'jobs',
                icon: 'fa-list-check',
                label: 'Jobs',
                lead: 'Every workload split into tasks, scheduled on the nodes and checked on a second one.',
                component: JobsDashboard,
            },
            {
                view: 'pipelines',
                icon: 'fa-diagram-project',
                label: 'Pipelines',
                lead: 'Multi-step linear & DAG workflows: Blender Render → Video, LoRA → GGUF Quantize, Photogrammetry.',
                component: PipelinesDashboard,
            },
            {
                view: 'sweeps',
                icon: 'fa-sliders',
                label: 'Sweeps',
                lead: 'One workload over a grid of parameters: every trial is a job, the best one is marked.',
                component: SweepsDashboard,
            },
            {
                view: 'serving',
                icon: 'fa-bolt',
                label: 'Serving',
                lead: 'Inference endpoints that scale with their queue, with revisions and traffic splits.',
                component: ServingDashboard,
            },
        ],
    },
    {
        section: '3D',
        items: [
            {
                view: '3d-models',
                icon: 'fa-cube',
                label: '3D Models',
                lead: 'Scenes (.blend and others) to render or to generate synthetic data from.',
                component: ThreeDModelsDashboard,
            },
            {
                view: 'renders',
                icon: 'fa-paintbrush',
                label: '3D Rendering',
                lead: 'Frames and videos of finished render jobs.',
                component: RendersDashboard,
            },
        ],
    },
    {
        section: 'AI',
        items: [
            {
                view: 'ai-models',
                icon: 'fa-robot',
                label: 'AI Models',
                lead: 'Model files or whole folders (e.g. Hugging Face snapshots) for inference, generation and serving.',
                component: AIModelsDashboard,
            },
            {
                view: 'datasets',
                icon: 'fa-database',
                label: 'Datasets',
                lead: 'Files uploaded or made by jobs; sealed datasets are inputs of new jobs.',
                component: DatasetsDashboard,
            },
            {
                view: 'experiments',
                icon: 'fa-flask',
                label: 'Experiments',
                lead: 'Training runs side by side: params, metrics, manifests and reproducible clones.',
                component: ExperimentsDashboard,
            },
            {
                view: 'model-registry',
                icon: 'fa-code-branch',
                label: 'Model Registry',
                lead: 'Versioned model artifacts, promoted from staging to production, with their lineage.',
                component: ModelRegistryDashboard,
            },
        ],
    },
    {
        section: 'Organization',
        items: [
            {
                view: 'organizations',
                icon: 'fa-building',
                label: 'Organizations',
                lead: 'Each organization by its groups (streams of work) and their projects: members, nodes, jobs and spend.',
                component: OrganizationsDashboard,
            },
            {
                view: 'groups',
                icon: 'fa-users',
                label: 'Groups',
                lead: 'The streams of work of an organization: their members and what they share.',
                component: GroupsDashboard,
            },
            {
                view: 'projects',
                icon: 'fa-diagram-project',
                label: 'Projects',
                lead: 'Projects of your organizations: members, quotas, budgets and secrets.',
                component: ProjectsDashboard,
            },
            {
                view: 'audit',
                icon: 'fa-clipboard-list',
                label: 'Audit Log',
                lead: 'Who changed what and when: your own trail, or a whole project for its admins.',
                component: AuditDashboard,
            },
        ],
    },
    {
        section: 'Account',
        items: [
            {
                view: 'credits',
                icon: 'fa-coins',
                label: 'Credits',
                lead: 'Your balance, the prices and every line of the ledger.',
                component: CreditsDashboard,
            },
            {
                view: 'settings',
                icon: 'fa-user-gear',
                label: 'Settings',
                lead: 'Profile, password, access tokens for the API and the CLI.',
                component: UserSettingsDashboard,
            },
        ],
    },
];

const PAGES = Object.fromEntries(
    MENU.flatMap(({ section, items }) => items.map((item) => [item.view, { ...item, section }])),
);

/** The page of `view` (the default page for an unknown one). */
export const pageOf = (view) => PAGES[view] || PAGES[DEFAULT_VIEW];
