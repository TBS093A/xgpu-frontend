/* eslint-disable */
// Auto-generated from xgpu-backend/application_v2/openapi.json by scripts/generate_api_types.py.
// Do not edit by hand; regenerate when backend OpenAPI schemas change.

export interface AccessTokenResponseSchema {
  created_at: string;
  expires_at?: string | null;
  id: number;
  last_used_at?: string | null;
  name: string;
  principal_kind: PrincipalKind;
  project_id?: number | null;
  revoked_at?: string | null;
  scopes: string[];
  service_account_id?: number | null;
  token_prefix: string;
  user_id?: number | null;
}

export interface AccessTokenWithSecretSchema {
  created_at: string;
  expires_at?: string | null;
  id: number;
  last_used_at?: string | null;
  name: string;
  principal_kind: PrincipalKind;
  project_id?: number | null;
  revoked_at?: string | null;
  scopes: string[];
  service_account_id?: number | null;
  token: string;
  token_prefix: string;
  user_id?: number | null;
}

export interface ActiveWorkloadSchema {
  allocated_cpu_cores?: number;
  allocated_gpu_uuids?: string[];
  allocated_ram_mb?: number;
  attempt_id: number;
  job_id: string;
  progress?: number;
  status: string;
  task_index: number;
  workload_type: string;
}

export interface AdvisoryRevokeIn {
  affected_package: string;
  cve_id: string;
  running_instances_by_decision?: Record<string, string[]>;
}

export interface AgentSelfSchema {
  address?: string | null;
  agent_version?: string | null;
  capabilities?: string[];
  cpu?: Record<string, unknown> | null;
  desktop_version?: string | null;
  gpu?: Record<string, unknown>[] | null;
  labels?: Record<string, string> | null;
  network_interfaces?: Record<string, unknown>[] | null;
  ram?: string | null;
  runner?: string | null;
  site?: string | null;
}

export interface AgentShutdownSchema {
  grace_seconds?: number;
  reason?: string | null;
}

export interface AiModelCreateSchema {
  architecture?: string | null;
  is_public?: boolean;
  name: string;
  project_id?: number | null;
  tags?: string[] | null;
  task?: string | null;
}

export interface AiModelPullResponseSchema {
  bytes_downloaded: number;
  created_at: string;
  error?: string | null;
  files_done: number;
  files_total: number;
  finished_at?: string | null;
  id: string;
  model_id: number;
  repo_id: string;
  revision: string;
  status: string;
  user_id: number;
}

export interface AiModelResponseSchema {
  architecture?: string;
  files?: StoredFile[] | null;
  id: number;
  is_public: boolean;
  name: string;
  path: string;
  project_id?: number | null;
  size_bytes?: number | null;
  tags?: string[] | null;
  task?: string;
  upload?: UploadPolicy | null;
  user_id: number;
}

export interface AiModelTaxonomyResponseSchema {
  architectures: TaxonomyOptionSchema[];
  tasks: TaxonomyOptionSchema[];
  total: number;
}

export interface AiModelUpdateSchema {
  architecture?: string | null;
  is_public?: boolean | null;
  name?: string | null;
  tags?: string[] | null;
  task?: string | null;
}

export interface AnswerSchema {
  error?: string | null;
  id: string;
  output?: unknown;
}

export interface AnswersSchema {
  answers: AnswerSchema[];
}

export interface ApprovalIssueSchema {
  artifact_digest?: string;
  input?: Record<string, unknown>;
  operation_name: string;
  plugin_id: string;
  project_id?: number | null;
  reason?: string;
  target_revision?: string;
  ttl_seconds?: number;
}

export interface AshaPrunerConfigSchema {
  min_step?: number;
  min_trials_at_rung?: number;
  reduction_factor?: number;
}

export interface AttemptEventSchema {
  error?: string | null;
  log_lines?: string[] | null;
  progress?: number | null;
  ready?: boolean | null;
  status?: "RUNNING" | "SUCCEEDED" | "FAILED" | "CHECKPOINT_SAVED" | null;
}

export interface AttemptSchema {
  allocated_cpu_cores?: number;
  allocated_gpu_uuids?: string[];
  allocated_ram_mb?: number;
  assigned_at: string;
  error: string | null;
  finished_at: string | null;
  id: number;
  progress: number;
  server_id: number | null;
  server_name?: string | null;
  server_site?: string | null;
  stage?: string | null;
  started_at: string | null;
  status: string;
}

export interface AuditEventSchema {
  action: string;
  actor_id: string;
  actor_type: string;
  after?: unknown;
  before?: unknown;
  id: number;
  meta?: Record<string, unknown> | null;
  occurred_at: string;
  project_id?: number | null;
  request_id?: string | null;
  resource_id: string;
  resource_type: string;
}

export interface Body_login_token_post {
  client_id?: string | null;
  client_secret?: string | null;
  grant_type?: string | null;
  password: string;
  scope?: string;
  username: string;
}

export interface BudgetReserveIn {
  amount: number | string;
}

export interface CapabilityCatalogItemSchema {
  category: "AI" | "RENDER" | "GENERAL";
  description: string;
  internal?: boolean;
  label: string;
  name: string;
}

export interface CapabilityInvokeSchema {
  caller_plugin_id?: string | null;
  payload?: Record<string, unknown>;
  project_id?: number | null;
}

export interface ChatCompletionCreateSchema {
  max_tokens?: number;
  messages: ChatMessageSchema[];
  model: string;
  routing_key?: string | null;
  stream?: boolean;
  temperature?: number;
  wait_seconds?: number;
}

export interface ChatMessageSchema {
  content: string;
  role: string;
}

export interface ClaimSchema {
  limit?: number;
  wait_seconds?: number;
}

export interface CleanupCategorySchema {
  category: string;
  count: number;
  label: string;
  sample_keys?: string[];
  size_bytes: number;
}

export interface CleanupSampleSchema {
  category: string;
  key: string;
  last_modified?: string | null;
  size_bytes: number;
}

export interface ComputePoolAccessCreateSchema {
  allow_submit?: boolean;
  role?: UserRole | null;
  user_id?: number | null;
}

export interface ComputePoolAccessSchema {
  allow_submit: boolean;
  created_at: string;
  id: number;
  pool_id: number;
  role?: UserRole | null;
  user_id?: number | null;
}

export interface ComputePoolAssignNodesSchema {
  preferred_subnet?: string | null;
  server_ids: number[];
}

export interface ComputePoolCreateSchema {
  access_policy?: PoolAccessPolicy;
  description?: string | null;
  labels?: Record<string, string>;
  name: string;
  preferred_subnet?: string | null;
  region?: string;
  server_ids?: number[];
  taints?: TaintSchema[];
  workload_kind?: PoolWorkloadKind;
}

export interface ComputePoolMergeSchema {
  delete_source?: boolean;
  source_pool_id: number;
}

export interface ComputePoolResponseSchema {
  access_policy: PoolAccessPolicy;
  created_at: string;
  description?: string | null;
  fabrics?: Record<string, unknown>[];
  id: number;
  labels?: Record<string, string> | null;
  name: string;
  nodes?: PoolNodeSummarySchema[];
  owner_id?: number | null;
  region: string;
  server_ids?: number[];
  taints?: Record<string, unknown>[] | null;
  updated_at: string;
  workload_kind: PoolWorkloadKind;
}

export interface ComputePoolUpdateSchema {
  access_policy?: PoolAccessPolicy | null;
  description?: string | null;
  labels?: Record<string, string> | null;
  region?: string | null;
  taints?: TaintSchema[] | null;
  workload_kind?: PoolWorkloadKind | null;
}

export interface CostEstimateIn {
  cpu_cores?: number;
  estimated_hours?: number;
  gpu_count?: number;
  gpu_sku?: string | null;
  pool_id?: number | null;
}

export interface CreditsSchema {
  balance: string;
  billing: boolean;
  may_use_other_nodes: boolean;
}

export interface DatasetCreateSchema {
  description?: string | null;
  is_public?: boolean;
  name: string;
  project_id?: number | null;
}

export interface DatasetResponseSchema {
  active_version?: number;
  created_at: string;
  description?: string | null;
  file_count?: number;
  id: number;
  is_public: boolean;
  job_id?: string | null;
  manifest_sha256?: string | null;
  name: string;
  path: string;
  project_id?: number | null;
  published_prefix?: string | null;
  sealed: boolean;
  sealed_at?: string | null;
  size_bytes?: number | null;
  upload?: UploadPolicy | null;
  user_id: number;
}

export interface DatasetUpdateSchema {
  description?: string | null;
  is_public?: boolean | null;
  name?: string | null;
}

export interface DecisionIn {
  approve?: boolean;
  exception_owner?: string | null;
  exception_reason?: string | null;
  project_id: number;
  runtime_profile?: string;
  scan_run_id: string;
  snapshot_id: string;
  ttl_hours?: number;
}

export interface EmbeddingsCreateSchema {
  input: string | string[];
  model: string;
  routing_key?: string | null;
  wait_seconds?: number;
}

export interface EndpointApiKeyCreateSchema {
  name: string;
  rpm_limit?: number | null;
  ttl_seconds?: number | null;
}

export interface EndpointApiKeyCreatedSchema {
  api_key: string;
  created_at: string;
  endpoint_id: string;
  expires_at?: string | null;
  id: string;
  key_prefix: string;
  last_used_at?: string | null;
  name: string;
  request_count?: number;
  revoked_at?: string | null;
  rpm_limit?: number | null;
  scopes: string[];
}

export interface EndpointApiKeySchema {
  created_at: string;
  endpoint_id: string;
  expires_at?: string | null;
  id: string;
  key_prefix: string;
  last_used_at?: string | null;
  name: string;
  request_count?: number;
  revoked_at?: string | null;
  rpm_limit?: number | null;
  scopes: string[];
}

export interface EndpointBenchmarkIn {
  concurrency?: number;
  experiment_id?: string | null;
  max_tokens?: number;
  prompt?: string;
  run_name?: string | null;
  save_to_experiment?: boolean;
  stream?: boolean;
  temperature?: number;
  timeout_seconds?: number;
  total_requests?: number;
  wait?: boolean;
}

export interface EndpointCreateSchema {
  idle_seconds?: number;
  max_replicas?: number;
  min_replicas?: number;
  name: string;
  params: Record<string, unknown>;
  project_id?: number | null;
  target_backlog?: number;
}

export interface EndpointMetricsSchema {
  avg_decode_tokens_per_second?: number | null;
  avg_inter_token_latency_ms?: number | null;
  avg_tokens_per_second?: number | null;
  done_count?: number;
  error_count?: number;
  error_rate?: number;
  latency_p50_ms?: number | null;
  latency_p95_ms?: number | null;
  peak_tokens_per_second?: number | null;
  peak_vram_mb?: number | null;
  sample_count?: number;
  total_completion_tokens?: number;
  total_prompt_tokens?: number;
  ttft_p50_ms?: number | null;
  ttft_p95_ms?: number | null;
}

export interface EndpointRevisionCreateSchema {
  params: Record<string, unknown>;
}

export interface EndpointRevisionSchema {
  activated_at: string | null;
  created_at: string;
  endpoint_id: string;
  id: string;
  params: Record<string, unknown>;
  replicas: string[];
  revision_number: number;
  runtime_id: string;
  state: string;
  traffic_weight: number;
}

export interface EndpointSchema {
  created_at: string;
  id: string;
  idle_seconds: number;
  is_loading?: boolean;
  last_request_at: string | null;
  loading_progress?: number;
  max_replicas: number;
  metrics?: EndpointMetricsSchema;
  min_replicas: number;
  name: string;
  open_requests: number;
  params: Record<string, unknown>;
  project_id?: number | null;
  replica_statuses?: ReplicaStatusSchema[];
  replicas: string[];
  revisions?: EndpointRevisionSchema[];
  target_backlog: number;
  user_id: number;
}

export type EntryKind = "GRANT" | "USAGE" | "EARNING" | "ADJUSTMENT";

export interface EntrySchema {
  amount: string;
  created_at: string;
  id: number;
  job_id: string | null;
  kind: EntryKind;
  note: string | null;
  seconds: number | null;
  server_id: number | null;
}

export interface EvalArenaRunIn {
  candidate_endpoint_ids: string[];
  custom_rubric?: string | null;
  dataset_id?: number | null;
  judge_endpoint_id?: string | null;
  max_tokens?: number;
  name: string;
  project_id?: number | null;
  prompts?: unknown[] | null;
  rubric?: string;
  save_to_experiment?: boolean;
  temperature?: number;
  timeout_seconds?: number;
}

export interface ExperimentCreateIn {
  description?: string | null;
  name: string;
  project_id: number;
  tags?: string[];
}

export interface ExternalHostImportResponse {
  agent_token?: string | null;
  created: boolean;
  server: ServerResponseSchema;
}

export interface ExternalHostImportSchema {
  address?: string | null;
  capabilities?: string[] | null;
  cpu?: Record<string, unknown> | null;
  description?: string;
  external_plugin_id: string;
  external_resource_version?: string;
  external_uid: string;
  gpu?: Record<string, unknown>[] | null;
  is_shared?: boolean;
  labels?: Record<string, string> | null;
  management_mode?: "observe-only" | "execution" | "managed";
  name: string;
  observed_at?: string | null;
  online?: boolean | null;
  pool_id?: number | null;
  project_id?: number | null;
  ram?: string;
  region?: string | null;
  server_type?: ServerType;
  site?: string;
  tasks_limit?: number;
  worker_type?: WorkerType | null;
}

export interface ExternalHostRetireResponse {
  remaining_attempts: number;
  retired: boolean;
  server: ServerResponseSchema;
}

export interface ExternalHostRetireSchema {
  external_plugin_id: string;
  external_uid: string;
  grace_seconds?: number;
  reason?: string;
}

export interface FileSchema {
  name: string;
  url: string;
}

export interface GpuHealthIngestSchema {
  samples: GpuSampleIn[];
  server_id: number;
}

export interface GpuSampleIn {
  device_index?: number;
  device_name?: string;
  device_uuid: string;
  ecc_uncorrected?: number;
  gpu_util_pct?: number | null;
  memory_total_mb?: number | null;
  memory_used_mb?: number | null;
  power_watts?: number | null;
  temperature_c?: number | null;
  throttled?: boolean;
  unsupported_metrics?: string[];
  xid_errors?: number[];
}

export interface GrantSchema {
  amount: number | string;
  note?: string | null;
}

export interface GroupAiModelResponseSchema {
  group_id: number;
  id: number;
  model_id: number;
}

export interface GroupCreateSchema {
  description: string;
  moderator_read_allowed?: boolean;
  moderator_remove_allowed?: boolean;
  moderator_write_allowed?: boolean;
  name: string;
  organization_id: number;
  user_read_allowed?: boolean;
  user_remove_allowed?: boolean;
  user_write_allowed?: boolean;
}

export interface GroupDatasetResponseSchema {
  dataset_id: number;
  group_id: number;
  id: number;
}

export interface GroupJobResponseSchema {
  group_id: number;
  id: number;
  job_id: string;
}

export interface GroupMemberAddSchema {
  role?: UserRole;
  user_id: number;
}

export interface GroupMemberResponseSchema {
  group_id: number;
  id: number;
  role: UserRole;
  user_id: number;
}

export interface GroupMemberUpdateSchema {
  role?: UserRole | null;
}

export interface GroupRenderResponseSchema {
  group_id: number;
  id: number;
  render_id: number;
}

export interface GroupResponseSchema {
  admin_id: number;
  ai_models: GroupAiModelResponseSchema[];
  datasets: GroupDatasetResponseSchema[];
  description: string;
  id: number;
  jobs: GroupJobResponseSchema[];
  members: GroupMemberResponseSchema[];
  moderator_write_allowed: boolean;
  name: string;
  organization_id?: number | null;
  renders: GroupRenderResponseSchema[];
  servers: GroupServerResponseSchema[];
  three_d_models: GroupThreeDModelResponseSchema[];
  user_write_allowed: boolean;
}

export interface GroupServerResponseSchema {
  group_id: number;
  id: number;
  server_id: number;
}

export interface GroupThreeDModelResponseSchema {
  group_id: number;
  id: number;
  model_id: number;
}

export interface GroupUpdateSchema {
  description?: string | null;
  moderator_read_allowed?: boolean | null;
  moderator_remove_allowed?: boolean | null;
  moderator_write_allowed?: boolean | null;
  name?: string | null;
  organization_id?: number | null;
  user_read_allowed?: boolean | null;
  user_remove_allowed?: boolean | null;
  user_write_allowed?: boolean | null;
}

export interface HTTPValidationError {
  detail?: ValidationError[];
}

export interface HeartbeatSchema {
  metrics?: Record<string, unknown> | null;
  running_attempt_ids?: number[];
}

export interface HuggingFaceModelSummarySchema {
  author?: string | null;
  downloads?: number;
  gated?: boolean;
  last_modified?: string | null;
  library_name?: string | null;
  likes?: number;
  pipeline_tag?: string | null;
  private?: boolean;
  repo_id: string;
  tags?: string[];
}

export interface HuggingFacePullCreateSchema {
  allow_patterns?: string[];
  architecture?: string | null;
  background?: boolean;
  hf_token?: string | null;
  ignore_patterns?: string[];
  is_public?: boolean;
  name?: string | null;
  project_id?: number | null;
  repo_id: string;
  revision?: string;
  tags?: string[] | null;
  task?: string | null;
}

export interface HuggingFacePullResponseSchema {
  model: AiModelResponseSchema;
  pull: AiModelPullResponseSchema;
}

export interface HuggingFaceSearchResponseSchema {
  items: HuggingFaceModelSummarySchema[];
}

export interface ImageGenerationOpenAiSchema {
  guidance_scale?: number | null;
  model: string;
  n?: number;
  prompt: string;
  response_format?: string;
  seed?: number;
  size?: string;
  steps?: number | null;
  wait_seconds?: number;
}

export interface InvokeSchema {
  input: Record<string, unknown>;
  routing_key?: string | null;
  wait_seconds?: number;
}

export interface JobCreateSchema {
  params?: Record<string, unknown>;
  placement?: PlacementConstraintsSchema | null;
  priority?: number;
  project_id?: number | null;
  secret_refs?: string[];
  workload_type: string;
}

export interface JobDetailSchema {
  created_at: string;
  error: string | null;
  executors?: JobExecutorSchema[];
  finished_at: string | null;
  id: string;
  last_schedule_attempt_at?: string | null;
  params: Record<string, unknown>;
  pending_detail?: string | null;
  pending_reason?: string | null;
  pipeline_id?: string | null;
  pipeline_step?: number | null;
  placement?: Record<string, unknown> | null;
  priority: number;
  progress: number;
  project_id?: number | null;
  result: Record<string, unknown> | null;
  secret_refs?: string[] | null;
  stage?: string | null;
  started_at: string | null;
  status: string;
  sweep_id?: string | null;
  sweep_trial?: number | null;
  tasks: TaskSchema[];
  user_id: number;
  workload_type: string;
}

export interface JobExecutorSchema {
  active?: boolean;
  gpu_uuids?: string[];
  server_id: number;
  server_name: string;
  site?: string | null;
}

export interface JobSchema {
  created_at: string;
  error: string | null;
  executors?: JobExecutorSchema[];
  finished_at: string | null;
  id: string;
  last_schedule_attempt_at?: string | null;
  params: Record<string, unknown>;
  pending_detail?: string | null;
  pending_reason?: string | null;
  pipeline_id?: string | null;
  pipeline_step?: number | null;
  placement?: Record<string, unknown> | null;
  priority: number;
  progress: number;
  project_id?: number | null;
  result: Record<string, unknown> | null;
  secret_refs?: string[] | null;
  stage?: string | null;
  started_at: string | null;
  status: string;
  sweep_id?: string | null;
  sweep_trial?: number | null;
  user_id: number;
  workload_type: string;
}

export type JobStatus = "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED";

export interface JsonRpcRequest {
  id?: string | number | null;
  jsonrpc?: string;
  method: string;
  params?: Record<string, unknown>;
}

export interface K8sEventIngestSchema {
  attempt_id?: number | null;
  cluster_uid: string;
  collector_id?: string | null;
  count?: number;
  event_type?: string;
  event_uid: string;
  involved_kind?: string;
  involved_name: string;
  job_id?: string | null;
  message: string;
  namespace: string;
  node_name?: string | null;
  operation_id?: string | null;
  project_id?: number | null;
  reason: string;
  resource_version: string;
  trace_id?: string | null;
}

export type LimitReductionPolicy = "ALLOW_EXISTING_BLOCK_NEW" | "PREEMPT_EXCESS";

export interface LogIngestSchema {
  attempt_id?: number | null;
  job_id?: string | null;
  level?: string;
  message: string;
  operation_id?: string | null;
  project_id?: number | null;
  redact_values?: string[];
  server_id?: number | null;
  source?: string;
  trace_id?: string | null;
}

export interface MetricBatchIn {
  points: MetricPointIn[];
}

export interface MetricPointIn {
  name: string;
  rank?: number;
  step: number;
  value: number;
}

export interface ModelDeployIn {
  ai_model_id?: number | null;
  context_length?: number;
  device?: string;
  endpoint_name?: string | null;
  kv_cache_quant?: string;
  max_replicas?: number;
  min_replicas?: number;
  parallel_slots?: number;
  quantization?: string;
  runtime?: string;
  target_endpoint_id?: string | null;
  task?: string;
}

export interface ModelFamilyCreateIn {
  eval_gate_rules?: Record<string, unknown> | null;
  framework?: string;
  license?: string | null;
  model_card?: string | null;
  name: string;
  project_id: number;
  require_eval_gate?: boolean;
}

export interface ModelFamilyUpdateIn {
  eval_gate_rules?: Record<string, unknown> | null;
  license?: string | null;
  model_card?: string | null;
  require_eval_gate?: boolean | null;
}

export interface ModelPreviewJobSchema {
  job_id: string;
  model_id: number;
  status: string;
}

export interface ModelPromoteIn {
  alias?: string | null;
  note?: string | null;
  override_gate?: boolean;
  stage: ModelStage;
}

export type ModelStage = "STAGING" | "PRODUCTION" | "ARCHIVED";

export interface ModelVersionCreateIn {
  aliases?: string[];
  artifact_digest: string;
  artifact_uri: string;
  base_version_id?: string | null;
  io_signature?: Record<string, unknown>;
  source_run_id?: string | null;
}

export interface NetworkPreferenceUpdateSchema {
  preferred_subnet?: string | null;
  server_ids: number[];
}

export interface NodeDrainRequestSchema {
  grace_seconds?: number;
  reason?: string | null;
}

export interface NodeLifecycleReasonSchema {
  reason?: string | null;
}

export type NodeLifecycleState = "SCHEDULABLE" | "CORDONED" | "DRAINING" | "MAINTENANCE" | "QUARANTINED";

export interface NodeQuarantineRequestSchema {
  drain_active?: boolean;
  grace_seconds?: number;
  reason: string;
}

export interface NodeUnquarantineRequestSchema {
  reason?: string | null;
  schedulable?: boolean;
}

export interface ObjectiveSchema {
  goal: "min" | "max";
  metric: string;
}

export interface OpenAiModelListSchema {
  data: OpenAiModelSchema[];
  object?: string;
}

export interface OpenAiModelSchema {
  created: number;
  id: string;
  object?: string;
  owned_by?: string;
  ready: boolean;
  replicas: number;
  runtime: string;
  task: string;
  xgpu_endpoint_id: string;
}

export interface OperationCallbackSchema {
  artifacts?: Record<string, unknown>[] | null;
  error?: string | null;
  logs_url?: string | null;
  output?: Record<string, unknown> | null;
  progress?: number | null;
  status?: OperationStatus | null;
  step?: Record<string, unknown> | null;
}

export interface OperationCancelSchema {
  reason?: string | null;
}

export type OperationStatus = "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED" | "TIMED_OUT";

export interface OperationSubmitSchema {
  approval_id?: string | null;
  artifact_digest?: string;
  caller_plugin_id?: string | null;
  deadline_seconds?: number | null;
  idempotency_key?: string | null;
  input?: Record<string, unknown>;
  operation_name: string;
  project_id?: number | null;
  target_revision?: string;
}

export interface OptimizePlanRequestSchema {
  ai_model_id: number;
  pool_id?: number | null;
  prefer_throughput?: boolean;
  target_context_length?: number;
}

export interface OrgCreateSchema {
  name: string;
  slug: string;
  storage_hard_quota_bytes?: number | null;
  storage_soft_quota_bytes?: number | null;
}

export interface OrgResponseSchema {
  created_at: string;
  id: number;
  name: string;
  owner_id: number | null;
  slug: string;
  storage_hard_quota_bytes?: number | null;
  storage_soft_quota_bytes?: number | null;
}

export interface Page_AiModelResponseSchema_ {
  items: AiModelResponseSchema[];
  limit: number;
  page: number;
  total_count: number;
}

export interface Page_AuditEventSchema_ {
  items: AuditEventSchema[];
  limit: number;
  page: number;
  total_count: number;
}

export interface Page_DatasetResponseSchema_ {
  items: DatasetResponseSchema[];
  limit: number;
  page: number;
  total_count: number;
}

export interface Page_EndpointSchema_ {
  items: EndpointSchema[];
  limit: number;
  page: number;
  total_count: number;
}

export interface Page_EntrySchema_ {
  items: EntrySchema[];
  limit: number;
  page: number;
  total_count: number;
}

export interface Page_FileSchema_ {
  items: FileSchema[];
  limit: number;
  page: number;
  total_count: number;
}

export interface Page_GroupResponseSchema_ {
  items: GroupResponseSchema[];
  limit: number;
  page: number;
  total_count: number;
}

export interface Page_JobSchema_ {
  items: JobSchema[];
  limit: number;
  page: number;
  total_count: number;
}

export interface Page_PipelineSchema_ {
  items: PipelineSchema[];
  limit: number;
  page: number;
  total_count: number;
}

export interface Page_ServerResponseSchema_ {
  items: ServerResponseSchema[];
  limit: number;
  page: number;
  total_count: number;
}

export interface Page_SweepSchema_ {
  items: SweepSchema[];
  limit: number;
  page: number;
  total_count: number;
}

export interface Page_ThreeDModelResponseSchema_ {
  items: ThreeDModelResponseSchema[];
  limit: number;
  page: number;
  total_count: number;
}

export interface Page_ThreeDRenderResponseSchema_ {
  items: ThreeDRenderResponseSchema[];
  limit: number;
  page: number;
  total_count: number;
}

export interface ParamDimSchema {
  choices?: unknown[];
  high?: number | null;
  kind: "float" | "log_float" | "int" | "categorical";
  low?: number | null;
  name: string;
  when_param?: string | null;
  when_value?: unknown;
}

export interface PipelineCreateSchema {
  name?: string | null;
  priority?: number;
  project_id?: number | null;
  steps: StepSpec[];
}

export interface PipelineSchema {
  created_at: string;
  current_step: number;
  error: string | null;
  finished_at: string | null;
  id: string;
  mode?: string;
  name: string | null;
  priority: number;
  project_id?: number | null;
  result: Record<string, unknown> | null;
  status: string;
  steps: StepSchema[];
  user_id: number;
}

export interface PlacementConstraintsSchema {
  accelerator_models?: string[];
  accelerator_vendor?: string | null;
  fallback_pools?: string[];
  node_selector?: Record<string, string>;
  pool?: string | null;
  region?: string | null;
  tolerations?: Record<string, unknown>[];
  workload_kind?: string | null;
}

export interface PlacementPlanRequestSchema {
  params?: Record<string, unknown>;
  placement?: PlacementConstraintsSchema | null;
  project_id?: number | null;
  workload_type: string;
}

export interface PluginDisableSchema {
  cascade?: boolean;
}

export type PluginHealthStatus = "UNKNOWN" | "HEALTHY" | "DEGRADED" | "UNREACHABLE";

export interface PluginInstallSchema {
  base_url?: string | null;
  ref?: string | null;
  repo: string;
}

export interface PluginInstallationResponse {
  base_url?: string | null;
  capabilities?: Record<string, unknown>[];
  catalog_revision: number;
  enabled_dependents?: string[];
  health_status: PluginHealthStatus;
  kind: string;
  last_error?: string | null;
  last_health_check_at?: string | null;
  name: string;
  operations?: Record<string, unknown>[];
  plugin_id: string;
  requires?: Record<string, unknown>[];
  source_ref?: string | null;
  source_repo?: string | null;
  state: PluginState;
  tool_namespace: string;
  ui?: Record<string, unknown> | null;
  unmet_dependencies?: Record<string, unknown>[];
  version: string;
}

export interface PluginOperationResponse {
  actor_id: string;
  actor_type: string;
  artifacts?: Record<string, unknown>[];
  caller_plugin_id?: string | null;
  cancel_semantics: string;
  correlation_id?: string | null;
  created_at: string;
  deadline_at?: string | null;
  error?: string | null;
  finished_at?: string | null;
  id: string;
  idempotency_key?: string | null;
  input_payload?: Record<string, unknown>;
  logs_url?: string | null;
  mode: string;
  operation_name: string;
  output_payload?: Record<string, unknown> | null;
  plugin_id: string;
  progress?: number;
  project_id?: number | null;
  status: OperationStatus;
  steps?: Record<string, unknown>[];
  updated_at: string;
}

export interface PluginRegisterSchema {
  base_url?: string | null;
  manifest: Record<string, unknown>;
}

export type PluginState = "INSTALLED" | "ENABLED" | "DISABLED" | "DEGRADED";

export type PoolAccessPolicy = "OPEN" | "RESTRICTED";

export interface PoolNodeSummarySchema {
  address?: string | null;
  capabilities?: string[] | null;
  gpu?: unknown[] | Record<string, unknown> | null;
  id: number;
  name: string;
  network_interfaces?: Record<string, unknown>[] | null;
  preferred_subnet?: string | null;
  public_ip?: string | null;
  site: string;
  status: ServerStatus;
}

export type PoolWorkloadKind = "general" | "training" | "inference" | "render";

export interface PricesSchema {
  credits_per_cpu_hour: string;
  credits_per_gpu_hour: string;
  provider_share: string;
}

export type PrincipalKind = "user" | "pat" | "service_account";

export interface ProjectBudgetIn {
  alert_thresholds_pct?: number[];
  exceeded_policy?: string;
  hard_limit?: number | string | null;
  soft_limit: number | string;
}

export interface ProjectCreateSchema {
  description?: string | null;
  group_id?: number | null;
  max_guest_tasks?: number | null;
  max_priority?: number | null;
  name: string;
  slug: string;
  storage_hard_quota_bytes?: number | null;
  storage_soft_quota_bytes?: number | null;
}

export interface ProjectGroupSchema {
  group_id: number | null;
}

export interface ProjectMemberResponseSchema {
  created_at: string;
  id: number;
  project_id: number;
  role: ProjectRole;
  user_id: number;
}

export interface ProjectMemberUpsertSchema {
  role?: ProjectRole;
  user_id: number;
}

export interface ProjectQuotaUpdateSchema {
  guaranteed_min_gpus?: number | null;
  limit_reduction_policy?: LimitReductionPolicy | null;
  max_concurrent_jobs?: number | null;
  max_cpu_cores?: number | null;
  max_gpu_hours?: number | null;
  max_gpus?: number | null;
  max_ram_mb?: number | null;
}

export interface ProjectResponseSchema {
  created_at: string;
  description?: string | null;
  group_id?: number | null;
  id: number;
  max_guest_tasks?: number | null;
  max_priority?: number | null;
  name: string;
  organization_id: number;
  owner_id?: number | null;
  slug: string;
  storage_hard_quota_bytes?: number | null;
  storage_soft_quota_bytes?: number | null;
}

export type ProjectRole = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";

export interface ProvisionEventSchema {
  error?: string | null;
  log_lines?: string[] | null;
  result?: Record<string, unknown> | null;
  status: "RUNNING" | "SUCCEEDED" | "FAILED";
}

export interface RateCardCreateSchema {
  effective_from?: string | null;
  gpu_sku?: string | null;
  name: string;
  pool_id?: number | null;
  provider_cpu_hour?: number | string;
  provider_gpu_hour: number | string;
  provider_user_id?: number | null;
  user_cpu_hour?: number | string;
  user_gpu_hour: number | string;
}

export interface RateCardResponseSchema {
  created_at: string;
  effective_from: string;
  gpu_sku?: string | null;
  id: number;
  is_active: boolean;
  name: string;
  pool_id?: number | null;
  provider_cpu_hour: string;
  provider_gpu_hour: string;
  provider_user_id?: number | null;
  user_cpu_hour: string;
  user_gpu_hour: string;
  version: number;
}

export interface ReplicaNodeStatusSchema {
  progress?: number;
  rank: number;
  ready?: boolean;
  server_id?: number | null;
  server_name?: string | null;
  stage?: string | null;
  status: string;
  task_id: number;
}

export interface ReplicaStatusSchema {
  job_id: string;
  nodes?: ReplicaNodeStatusSchema[];
  progress?: number;
  ready?: boolean;
  revision_id?: string | null;
  status: string;
}

export interface RequestSchema {
  created_at: string;
  error?: string | null;
  finished_at: string | null;
  id: string;
  output?: unknown;
  revision_id?: string | null;
  status: string;
}

export interface RevokeDecisionIn {
  reason: string;
  running_instance_ids?: string[];
}

export interface RollbackSchema {
  target_revision_id: string;
}

export interface RunCreateIn {
  base_model_version_id?: string | null;
  dataset_version_id?: string | null;
  job_id?: string | null;
  manifest?: Record<string, unknown> | null;
  name: string;
  notes?: string | null;
  params?: Record<string, unknown>;
  tags?: string[];
}

export type ScanRunStatus = "CLEAN" | "VULNERABLE" | "PARTIAL" | "ERROR";

export interface SecretCreateSchema {
  description?: string | null;
  kind?: SecretKind;
  name: string;
  value: string;
}

export type SecretKind = "GENERIC" | "REGISTRY_CREDENTIALS" | "CLOUD_IDENTITY" | "ENV_VAR";

export interface SecretRefResponseSchema {
  created_at: string;
  created_by_actor?: string | null;
  current_version: number;
  description?: string | null;
  id: number;
  kind: SecretKind;
  name: string;
  project_id: number;
  revoked_at?: string | null;
  updated_at: string;
}

export interface SecretRotateSchema {
  value: string;
}

export interface ServerAvailabilityResponseSchema {
  capabilities: Record<string, number>;
  online_workers: number;
}

export interface ServerCapabilitiesUpdateSchema {
  add?: string[] | null;
  capabilities?: string[] | null;
  remove?: string[] | null;
  reset_to_agent?: boolean;
}

export interface ServerCreateSchema {
  capabilities?: string[] | null;
  description: string;
  is_shared?: boolean;
  labels?: Record<string, string> | null;
  name: string;
  pool_id?: number | null;
  region?: string | null;
  taints?: TaintSchema[] | null;
  tasks_limit?: number;
  type: ServerType;
  worker_type?: WorkerType | null;
}

export interface ServerProvisionCreateSchema {
  image?: string | null;
  kind?: "python_runtime" | "docker_image" | "verify_tools" | "install_tools" | "agent_upgrade" | "desktop_upgrade";
  packages?: string[];
  preset?: "ai-default" | "custom" | null;
  python_version?: string | null;
  tools?: string[];
  torch_version?: string | null;
  version?: string | null;
}

export interface ServerProvisionResponseSchema {
  created_at: string;
  error?: string | null;
  finished_at?: string | null;
  id: string;
  kind: string;
  log_tail?: string | null;
  result?: Record<string, unknown> | null;
  server_id: number;
  spec: Record<string, unknown>;
  started_at?: string | null;
  status: string;
  user_id?: number | null;
}

export interface ServerResponseSchema {
  active_workloads?: ActiveWorkloadSchema[];
  address?: string | null;
  agent_runner?: string | null;
  agent_version?: string | null;
  capabilities?: string[] | null;
  capabilities_override?: string[] | null;
  checks_failed?: number;
  checks_passed?: number;
  cpu: Record<string, unknown> | null;
  description: string;
  desktop_update_available?: boolean;
  desktop_version?: string | null;
  drain_deadline_at?: string | null;
  external_plugin_id?: string | null;
  external_resource_version?: string | null;
  external_uid?: string | null;
  gpu: unknown[] | Record<string, unknown> | null;
  id: number;
  is_shared: boolean;
  labels?: Record<string, unknown> | null;
  last_heartbeat_at?: string | null;
  last_metrics?: Record<string, unknown> | null;
  last_observed_at?: string | null;
  latest_agent_version?: string | null;
  latest_desktop_version?: string | null;
  lifecycle_reason?: string | null;
  lifecycle_state?: NodeLifecycleState;
  lifecycle_updated_at?: string | null;
  management_mode?: string;
  name: string;
  network_interfaces?: Record<string, unknown>[] | null;
  pool_id?: number | null;
  pool_name?: string | null;
  preferred_subnet?: string | null;
  public_ip?: string | null;
  ram?: string | null;
  region?: string | null;
  reported_capabilities?: string[] | null;
  reputation?: number;
  site: string;
  status: ServerStatus;
  taints?: Record<string, unknown>[] | null;
  tasks_limit: number;
  type: ServerType;
  update_available?: boolean;
  user_id: number;
  worker_type: WorkerType | null;
}

export type ServerStatus = "ONLINE" | "OFFLINE";

export type ServerType = "AI" | "RENDER";

export interface ServerUpdateSchema {
  capabilities?: string[] | null;
  description?: string | null;
  is_shared?: boolean | null;
  labels?: Record<string, string> | null;
  name?: string | null;
  pool_id?: number | null;
  region?: string | null;
  taints?: TaintSchema[] | null;
  tasks_limit?: number | null;
  type?: ServerType | null;
  worker_type?: WorkerType | null;
}

export interface ServerVerificationRecordSchema {
  attempt_id: number;
  error?: string | null;
  finished_at?: string | null;
  job_id: string;
  status: string;
  task_id: number;
  verification: string;
  workload_type: string;
}

export interface ServerWithTokenSchema {
  active_workloads?: ActiveWorkloadSchema[];
  address?: string | null;
  agent_runner?: string | null;
  agent_version?: string | null;
  capabilities?: string[] | null;
  capabilities_override?: string[] | null;
  checks_failed?: number;
  checks_passed?: number;
  cpu: Record<string, unknown> | null;
  description: string;
  desktop_update_available?: boolean;
  desktop_version?: string | null;
  drain_deadline_at?: string | null;
  external_plugin_id?: string | null;
  external_resource_version?: string | null;
  external_uid?: string | null;
  gpu: unknown[] | Record<string, unknown> | null;
  id: number;
  is_shared: boolean;
  labels?: Record<string, unknown> | null;
  last_heartbeat_at?: string | null;
  last_metrics?: Record<string, unknown> | null;
  last_observed_at?: string | null;
  latest_agent_version?: string | null;
  latest_desktop_version?: string | null;
  lifecycle_reason?: string | null;
  lifecycle_state?: NodeLifecycleState;
  lifecycle_updated_at?: string | null;
  management_mode?: string;
  name: string;
  network_interfaces?: Record<string, unknown>[] | null;
  pool_id?: number | null;
  pool_name?: string | null;
  preferred_subnet?: string | null;
  public_ip?: string | null;
  ram?: string | null;
  region?: string | null;
  reported_capabilities?: string[] | null;
  reputation?: number;
  site: string;
  status: ServerStatus;
  taints?: Record<string, unknown>[] | null;
  tasks_limit: number;
  token: string;
  type: ServerType;
  update_available?: boolean;
  user_id: number;
  worker_type: WorkerType | null;
}

export interface ServiceAccountCreateSchema {
  description?: string | null;
  name: string;
}

export interface ServiceAccountResponseSchema {
  created_at: string;
  description?: string | null;
  id: number;
  is_active: boolean;
  name: string;
  project_id: number;
  revoked_at?: string | null;
}

export interface SnapshotScanIn {
  adapter_version?: string;
  artifact_digest: string;
  artifact_kind?: string;
  commit_sha: string;
  coverage?: Record<string, unknown>;
  dependency_digest: string;
  findings?: Record<string, unknown>[];
  policy_version: string;
  project_id: number;
  registry_ref?: string | null;
  repo_url: string;
  runtime_profile?: string;
  sbom_components?: string[];
  sbom_digest: string;
  scanner_versions?: Record<string, string>;
  signature_verified?: boolean;
  status: ScanRunStatus;
}

export interface StepSchema {
  bindings?: Record<string, string> | null;
  depends_on?: string[] | null;
  error_policy?: "FAIL_PIPELINE" | "CONTINUE_ON_ERROR";
  id?: string | null;
  index: number;
  job: JobSchema | null;
  params?: Record<string, unknown>;
  workload_type: string;
}

export interface StepSpec {
  bindings?: Record<string, string> | null;
  depends_on?: string[] | null;
  error_policy?: "FAIL_PIPELINE" | "CONTINUE_ON_ERROR";
  id?: string | null;
  params?: Record<string, unknown>;
  workload_type: string;
}

export interface StorageAlertSchema {
  critical_threshold_percent?: number;
  level?: string;
  reasons?: string[];
  warning_threshold_percent?: number;
}

export interface StorageCapacitySchema {
  free_bytes: number;
  source: string;
  total_bytes: number;
  used_bytes: number;
  used_percent: number;
}

export interface StorageCleanupPreviewSchema {
  categories: CleanupCategorySchema[];
  include_failed_jobs: boolean;
  min_age_hours: number;
  samples: CleanupSampleSchema[];
  scope: string;
  total_bytes: number;
  total_count: number;
}

export interface StorageCleanupRequestSchema {
  categories?: string[] | null;
  dry_run?: boolean;
  include_failed_jobs?: boolean;
  min_age_hours?: number;
}

export interface StorageCleanupResultSchema {
  candidate_bytes: number;
  candidate_count: number;
  categories: CleanupCategorySchema[];
  deleted_count: number;
  dry_run: boolean;
  reclaimed_bytes: number;
  samples: CleanupSampleSchema[];
}

export interface StorageQuotaStatusSchema {
  hard_exceeded?: boolean;
  hard_limit_bytes?: number | null;
  hard_percent?: number | null;
  scope?: string;
  soft_exceeded?: boolean;
  soft_limit_bytes?: number | null;
  soft_percent?: number | null;
  used_bytes?: number;
}

export interface StorageQuotaUpdateSchema {
  storage_hard_quota_bytes?: number | null;
  storage_soft_quota_bytes?: number | null;
}

export interface StorageSectionStatsSchema {
  count: number;
  label: string;
  size_bytes: number;
}

export interface StorageStatsResponseSchema {
  alert?: StorageAlertSchema;
  bucket_used_bytes: number;
  capacity?: StorageCapacitySchema | null;
  quota?: StorageQuotaStatusSchema;
  reclaimable_bytes?: number;
  reclaimable_count?: number;
  sections: Record<string, StorageSectionStatsSchema>;
  total_catalog_bytes: number;
}

export interface StoredFile {
  key: string;
  url: string;
}

export interface StreamChunkSchema {
  done?: boolean;
  error?: string | null;
  request_id: string;
  tokens?: string[];
}

export interface SweepCreateSchema {
  grid?: Record<string, unknown[]> | null;
  max_parallel?: number;
  max_trials?: number | null;
  n_startup_trials?: number;
  name?: string | null;
  objective?: ObjectiveSchema | null;
  params?: Record<string, unknown>;
  priority?: number;
  project_id?: number | null;
  pruner?: AshaPrunerConfigSchema | null;
  search_space?: ParamDimSchema[] | null;
  seed?: number;
  strategy?: "tpe" | "random";
  trials?: Record<string, unknown>[] | null;
  workload_type: string;
}

export interface SweepSchema {
  created_at: string;
  error: string | null;
  finished_at: string | null;
  id: string;
  max_parallel: number;
  name: string | null;
  objective: ObjectiveSchema | null;
  priority: number;
  project_id?: number | null;
  result: Record<string, unknown> | null;
  search_config?: Record<string, unknown> | null;
  status: string;
  trials: TrialSchema[];
  user_id: number;
  workload_type: string;
}

export type TaintEffect = "NoSchedule" | "PreferNoSchedule";

export interface TaintSchema {
  effect?: TaintEffect;
  key: string;
  value?: string | null;
}

export interface TaskSchema {
  attempt_list?: AttemptSchema[];
  attempts: number;
  error: string | null;
  group_id: number;
  id: number;
  index: number;
  progress: number;
  rank: number;
  spec: Record<string, unknown>;
  status: string;
  verification?: string | null;
  verifies_task_id?: number | null;
}

export interface TaxonomyOptionSchema {
  count?: number;
  description: string;
  label: string;
  value: string;
}

export interface TextCompletionCreateSchema {
  max_tokens?: number;
  model: string;
  prompt: string | string[];
  routing_key?: string | null;
  stop?: string | string[] | null;
  stream?: boolean;
  temperature?: number;
  wait_seconds?: number;
}

export interface ThreeDModelCreateSchema {
  extension: string;
  name: string;
  project_id?: number | null;
  size: string;
}

export interface ThreeDModelResponseSchema {
  download_url?: string | null;
  extension: string;
  id: number;
  name: string;
  path: string;
  preview_extension?: string | null;
  preview_url?: string | null;
  project_id?: number | null;
  size: string;
  size_bytes?: number | null;
  upload_url?: string | null;
  user_id: number;
  version: string;
}

export interface ThreeDModelUpdateSchema {
  name: string;
}

export interface ThreeDModelVersionCreateSchema {
  extension?: string | null;
  size?: string | null;
  version?: string | null;
}

export interface ThreeDRenderResponseSchema {
  files?: StoredFile[] | null;
  id: number;
  job_id?: string | null;
  model_id: number | null;
  name: string;
  path: string;
  project_id?: number | null;
  size_bytes?: number | null;
  user_id: number;
}

export interface ThreeDRenderUpdateSchema {
  name: string;
}

export interface TokenCreateSchema {
  name: string;
  project_id?: number | null;
  scopes: string[];
  ttl_seconds?: number | null;
}

export interface TraceSpanIngestSchema {
  attributes?: Record<string, unknown>;
  duration_ms?: number;
  name: string;
  parent_span_id?: string | null;
  project_id?: number | null;
  service: string;
  span_id: string;
  status?: string;
  trace_id: string;
}

export interface TrafficWeightsSchema {
  weights: Record<string, number>;
}

export interface TrialMetricReportSchema {
  step: number;
  value: number;
}

export interface TrialSchema {
  index: number;
  job: JobSchema | null;
  overrides: Record<string, unknown>;
}

export interface UploadPolicy {
  fields: Record<string, unknown>;
  url: string;
}

export interface UserAdminResponseSchema {
  avatar: string | null;
  email: string;
  id: number;
  is_active: boolean;
  is_banned: boolean;
  login: string;
  max_guest_tasks?: number | null;
  max_priority?: number | null;
  objections: string | null;
  role: UserRole;
}

export interface UserAdminUpdateSchema {
  avatar?: string | null;
  email?: string | null;
  is_active?: boolean | null;
  is_banned?: boolean | null;
  max_guest_tasks?: number | null;
  max_priority?: number | null;
  objections?: string | null;
  password?: string | null;
  role?: UserRole | null;
}

export interface UserDeleteSchema {
  password: string;
}

export interface UserRegisterSchema {
  email: string;
  login: string;
  password: string;
}

export interface UserResponseSchema {
  avatar: string | null;
  email: string;
  id: number;
  login: string;
  role: UserRole;
}

export type UserRole = "USER" | "PRO_USER" | "ADMIN" | "SUPER_ADMIN";

export interface UserUpdateProfileSchema {
  current_password: string;
  email: string;
  new_password: string;
}

export interface UserUpdateSchema {
  avatar?: string | null;
  email?: string | null;
  new_password?: string | null;
  old_password?: string | null;
}

export interface ValidationError {
  ctx?: Record<string, unknown>;
  input?: unknown;
  loc: (string | number)[];
  msg: string;
  type: string;
}

export interface VerifyDispatchIn {
  adapter_version?: string | null;
  artifact_digest: string;
  commit_sha?: string | null;
  dependency_digest?: string | null;
  project_id: number;
  registry_ref?: string | null;
  runtime_profile?: string;
}

export interface WebhookCreateSchema {
  events: string[];
  kind?: string;
  name: string;
  project_id?: number | null;
  signing_secret?: string | null;
  url: string;
}

export interface WebhookCreatedResponseSchema {
  created_at: string;
  events: string[];
  failure_count?: number;
  has_secret?: boolean;
  id: string;
  is_active: boolean;
  kind: string;
  last_error?: string | null;
  last_status_code?: number | null;
  last_triggered_at?: string | null;
  name: string;
  project_id?: number | null;
  signing_secret?: string | null;
  url: string;
  user_id: number;
}

export interface WebhookEventCatalogItem {
  description: string;
  event: string;
  label: string;
}

export interface WebhookResponseSchema {
  created_at: string;
  events: string[];
  failure_count?: number;
  has_secret?: boolean;
  id: string;
  is_active: boolean;
  kind: string;
  last_error?: string | null;
  last_status_code?: number | null;
  last_triggered_at?: string | null;
  name: string;
  project_id?: number | null;
  url: string;
  user_id: number;
}

export interface WebhookTestResultSchema {
  error?: string | null;
  ok: boolean;
  status_code?: number | null;
}

export interface WebhookUpdateSchema {
  events?: string[] | null;
  is_active?: boolean | null;
  kind?: string | null;
  name?: string | null;
  url?: string | null;
}

export type WorkerType = "MASTER" | "SLAVE";

export interface WorkspaceCreateSchema {
  expose_public_port?: boolean;
  gpu_count?: number;
  home_volume_id?: string | null;
  idle_timeout_seconds?: number;
  kind?: WorkspaceKind;
  project_id: number;
}

export interface WorkspaceCreatedSchema {
  gpu_allocated: boolean;
  gpu_count: number;
  home_volume_id: string;
  idle_timeout_seconds: number;
  kind: string;
  last_activity_at: string;
  owner_user_id: number;
  project_id: number;
  proxy_auth_token: string;
  proxy_path: string;
  state: string;
  workspace_id: string;
}

export interface WorkspaceFileSchema {
  content?: string;
  path: string;
}

export type WorkspaceKind = "jupyter" | "vscode" | "ssh";

export interface WorkspaceResponseSchema {
  gpu_allocated: boolean;
  gpu_count: number;
  home_volume_id: string;
  idle_timeout_seconds: number;
  kind: string;
  last_activity_at: string;
  owner_user_id: number;
  project_id: number;
  proxy_path: string;
  state: string;
  workspace_id: string;
}

export type ApiPath =
  | "/3d/models"
  | "/3d/models/{model_id}"
  | "/3d/models/{model_id}/preview"
  | "/3d/models/{model_id}/versions"
  | "/3d/renders"
  | "/3d/renders/{render_id}"
  | "/admin/billing/rate-cards"
  | "/admin/users"
  | "/admin/users/{user_id}"
  | "/admin/users/{user_id}/credits"
  | "/admission/v1/advisories/revoke"
  | "/admission/v1/decisions"
  | "/admission/v1/decisions/{decision_id}/revoke"
  | "/admission/v1/snapshots"
  | "/admission/v1/verify"
  | "/agent/v1/attempts/{attempt_id}/chunks"
  | "/agent/v1/attempts/{attempt_id}/events"
  | "/agent/v1/attempts/{attempt_id}/requests"
  | "/agent/v1/attempts/{attempt_id}/responses"
  | "/agent/v1/attempts/{attempt_id}/secrets"
  | "/agent/v1/attempts/{attempt_id}/transfer-refresh"
  | "/agent/v1/heartbeat"
  | "/agent/v1/provisions/{provision_id}/events"
  | "/agent/v1/self"
  | "/agent/v1/shutdown"
  | "/agent/v1/work"
  | "/ai/models"
  | "/ai/models/huggingface/search"
  | "/ai/models/pull-huggingface"
  | "/ai/models/pulls/{pull_id}"
  | "/ai/models/taxonomy"
  | "/ai/models/{model_id}"
  | "/ai/models/{model_id}/pulls"
  | "/audit/events"
  | "/audit/events/export"
  | "/billing/estimate"
  | "/billing/rate-cards"
  | "/billing/usage"
  | "/compute/v1/import-host"
  | "/compute/v1/retire-host"
  | "/credits"
  | "/credits/entries"
  | "/credits/prices"
  | "/datasets"
  | "/datasets/{dataset_id}"
  | "/datasets/{dataset_id}/files"
  | "/datasets/{dataset_id}/seal"
  | "/datasets/{dataset_id}/staging-upload"
  | "/datasets/{dataset_id}/versions"
  | "/datasets/{dataset_id}/versions/{version}/verify"
  | "/endpoints"
  | "/endpoints/optimize-plan"
  | "/endpoints/{endpoint_id}"
  | "/endpoints/{endpoint_id}/benchmark"
  | "/endpoints/{endpoint_id}/invoke"
  | "/endpoints/{endpoint_id}/keys"
  | "/endpoints/{endpoint_id}/keys/{key_id}"
  | "/endpoints/{endpoint_id}/keys/{key_id}/rotate"
  | "/endpoints/{endpoint_id}/requests/{request_id}"
  | "/endpoints/{endpoint_id}/revisions"
  | "/endpoints/{endpoint_id}/revisions/{revision_id}/ready"
  | "/endpoints/{endpoint_id}/rollback"
  | "/endpoints/{endpoint_id}/traffic"
  | "/experiments/v1/arena/rubrics"
  | "/experiments/v1/arena/run"
  | "/experiments/v1/experiments"
  | "/experiments/v1/experiments/{experiment_id}"
  | "/experiments/v1/experiments/{experiment_id}/compare"
  | "/experiments/v1/experiments/{experiment_id}/runs"
  | "/experiments/v1/experiments/{experiment_id}/series"
  | "/experiments/v1/runs/{run_id}"
  | "/experiments/v1/runs/{run_id}/clone"
  | "/experiments/v1/runs/{run_id}/manifest"
  | "/experiments/v1/runs/{run_id}/metrics"
  | "/experiments/v1/runs/{run_id}/metrics/{metric_name}"
  | "/groups"
  | "/groups/{group_id}"
  | "/groups/{group_id}/3d-models/{object_id}"
  | "/groups/{group_id}/ai-models/{object_id}"
  | "/groups/{group_id}/datasets/{object_id}"
  | "/groups/{group_id}/jobs/{object_id}"
  | "/groups/{group_id}/members"
  | "/groups/{group_id}/members/{user_id}"
  | "/groups/{group_id}/renders/{object_id}"
  | "/groups/{group_id}/servers/{object_id}"
  | "/health/live"
  | "/health/ready"
  | "/health/startup"
  | "/jobs"
  | "/jobs/placement-plan"
  | "/jobs/{job_id}"
  | "/jobs/{job_id}/attempts/{attempt_id}/log"
  | "/jobs/{job_id}/cancel"
  | "/jobs/{job_id}/logs"
  | "/jobs/{job_id}/outputs"
  | "/jobs/{job_id}/outputs/manifest"
  | "/jobs/{job_id}/placement"
  | "/jobs/{job_id}/transfer-refresh"
  | "/logout"
  | "/mcp"
  | "/mcp/tools"
  | "/metrics"
  | "/models/v1/families"
  | "/models/v1/families/{family_id}"
  | "/models/v1/families/{family_id}/versions"
  | "/models/v1/versions/{version_id}/deploy"
  | "/models/v1/versions/{version_id}/lineage"
  | "/models/v1/versions/{version_id}/promote"
  | "/organizations"
  | "/organizations/{org_id}/overview"
  | "/organizations/{org_id}/projects"
  | "/organizations/{org_id}/quota"
  | "/pipelines"
  | "/pipelines/{pipeline_id}"
  | "/pipelines/{pipeline_id}/cancel"
  | "/plugins"
  | "/plugins/approvals"
  | "/plugins/available"
  | "/plugins/install"
  | "/plugins/operations"
  | "/plugins/operations/{operation_id}"
  | "/plugins/operations/{operation_id}/callback"
  | "/plugins/operations/{operation_id}/cancel"
  | "/plugins/register"
  | "/plugins/{plugin_id}"
  | "/plugins/{plugin_id}/capabilities/{capability_name}"
  | "/plugins/{plugin_id}/disable"
  | "/plugins/{plugin_id}/enable"
  | "/plugins/{plugin_id}/health-check"
  | "/plugins/{plugin_id}/impact"
  | "/pools"
  | "/pools/{pool_id}"
  | "/pools/{pool_id}/access"
  | "/pools/{pool_id}/access/{access_id}"
  | "/pools/{pool_id}/merge"
  | "/pools/{pool_id}/nodes"
  | "/pools/{pool_id}/nodes/{server_id}"
  | "/projects"
  | "/projects/{project_id}"
  | "/projects/{project_id}/budget"
  | "/projects/{project_id}/budget/evaluate"
  | "/projects/{project_id}/budget/reserve"
  | "/projects/{project_id}/group"
  | "/projects/{project_id}/members"
  | "/projects/{project_id}/members/{user_id}"
  | "/projects/{project_id}/quota"
  | "/projects/{project_id}/quotas"
  | "/projects/{project_id}/secrets"
  | "/projects/{project_id}/secrets/{secret_id}"
  | "/projects/{project_id}/secrets/{secret_id}/rotate"
  | "/projects/{project_id}/service-accounts"
  | "/projects/{project_id}/service-accounts/{sa_id}"
  | "/projects/{project_id}/service-accounts/{sa_id}/tokens"
  | "/register"
  | "/servers"
  | "/servers/availability"
  | "/servers/capabilities/catalog"
  | "/servers/networks"
  | "/servers/networks/preference"
  | "/servers/provisions/{provision_id}"
  | "/servers/{server_id}"
  | "/servers/{server_id}/capabilities"
  | "/servers/{server_id}/cordon"
  | "/servers/{server_id}/drain"
  | "/servers/{server_id}/maintenance"
  | "/servers/{server_id}/provisions"
  | "/servers/{server_id}/quarantine"
  | "/servers/{server_id}/token"
  | "/servers/{server_id}/uncordon"
  | "/servers/{server_id}/unquarantine"
  | "/servers/{server_id}/verifications"
  | "/storage/cleanup"
  | "/storage/cleanup/preview"
  | "/storage/stats"
  | "/sweeps"
  | "/sweeps/{sweep_id}"
  | "/sweeps/{sweep_id}/cancel"
  | "/sweeps/{sweep_id}/trials/{trial_index}/metrics"
  | "/telemetry/v1/alerts"
  | "/telemetry/v1/hosts/{server_id}/summary"
  | "/telemetry/v1/ingest/gpu-health"
  | "/telemetry/v1/ingest/k8s-events"
  | "/telemetry/v1/ingest/logs"
  | "/telemetry/v1/ingest/traces"
  | "/telemetry/v1/logs"
  | "/telemetry/v1/metrics"
  | "/telemetry/v1/otlp/v1/logs"
  | "/telemetry/v1/otlp/v1/metrics"
  | "/telemetry/v1/otlp/v1/traces"
  | "/telemetry/v1/timeline"
  | "/telemetry/v1/traces/{trace_id}"
  | "/token"
  | "/tokens/pat"
  | "/tokens/{token_id}"
  | "/user/delete"
  | "/user/profile"
  | "/users/me"
  | "/v1/audio/transcriptions"
  | "/v1/chat/completions"
  | "/v1/completions"
  | "/v1/embeddings"
  | "/v1/images/generations"
  | "/v1/models"
  | "/v1/models/{model_id}"
  | "/webhooks"
  | "/webhooks/events"
  | "/webhooks/{webhook_id}"
  | "/webhooks/{webhook_id}/test"
  | "/workloads"
  | "/workspaces"
  | "/workspaces/{workspace_id}/files"
  | "/workspaces/{workspace_id}/reconnect"
  | "/workspaces/{workspace_id}/terminate";
