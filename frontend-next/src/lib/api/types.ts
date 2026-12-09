/**
 * Authoritative TypeScript contracts aligned with the verified FastAPI schemas
 * in `D:\projects\guardian-mainline-20261205\src\`.
 */

// ---------------------------------------------------------------------------
// Shared Transport & Error Envelopes
// ---------------------------------------------------------------------------

export interface ValidationErrorItem {
  loc: Array<string | number>;
  msg: string;
  type?: string;
}

export interface StructuredErrorIssue {
  field: string;
  message: string;
}

export interface StructuredErrorDetail {
  code: string;
  message: string;
  current_revision?: number | null;
  current_boundary_revision?: number | null;
  item_id?: string | null;
  assignment_id?: string | null;
  issues?: StructuredErrorIssue[] | null;
}

export interface ApiSuccess<T> {
  ok: true;
  data: T;
  status: number;
  latencyMs: number;
  headers?: Headers;
}

export interface ApiFailure {
  ok: false;
  error: string;
  status?: number;
  code?: string;
  detail?: StructuredErrorDetail;
  validationErrors?: ValidationErrorItem[];
  retryAfterSeconds?: number;
  aborted?: boolean;
  isNetworkError?: boolean;
  isTimeout?: boolean;
  latencyMs: number;
}

export type ApiResult<T> = ApiSuccess<T> | ApiFailure;

export interface RequestOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

// ---------------------------------------------------------------------------
// System, Health, Overview & Legacy Compatibility (`/api/health`, `/api/overview`)
// ---------------------------------------------------------------------------

export interface MapCenter {
  lat: number;
  lon: number;
}

export type DatabaseStatus =
  | "sqlite_ready"
  | "sqlite_unavailable"
  | "in_memory";

export interface HealthResponse {
  status: string;
  app_name: string;
  app_title: string;
  version: string;
  phase: string;
  is_simulated: boolean;
  hardware_connected: boolean;
  database?: DatabaseStatus;
  timestamp: string;
  map_center: MapCenter;
}

export type OverviewActivitySource = "planning" | "assignment" | "playback";

export interface OverviewActivity {
  timestamp: string;
  source: OverviewActivitySource;
  mission_id: string;
  event: string;
}

export interface WorkspaceOverview {
  database: DatabaseStatus;
  mission_count: number;
  missions_by_status: Record<MissionStatus, number>;
  virtual_uavs: number;
  available_uavs: number;
  assigned_uavs: number;
  playback_by_status: Record<SimulationStatus, number>;
  communication: Record<"available" | "interrupted" | "restored", number>;
  playback_mean_battery: number | null;
  active_incidents: number;
  acknowledged_incidents: number;
  resolved_incidents: number;
  unresolved_warnings: number;
  unresolved_critical: number;
  running_safety_demonstrations: number;
  recent_activity: OverviewActivity[];
}

export interface MissionScenario {
  id: string;
  name: string;
  description: string;
  priority_targets: string[];
}

export interface MissionScenariosResponse {
  scenarios: MissionScenario[];
}

export interface MissionStatusResponse {
  status: "active_plan_only" | "idle" | string;
  is_simulated: boolean;
  hardware_connected?: boolean;
  active_mission: string | Record<string, unknown> | null;
  mission_count?: number;
  coverage_pct: number;
  zones: unknown[];
  message: string;
}

/** Legacy Phase 3 stub response from `/api/drones`. Authoritative UAVs live at `/api/fleet`. */
export interface SimulatedDrone {
  id: string;
  [key: string]: unknown;
}

export interface DronesResponse {
  is_simulated: boolean;
  label: string;
  count: number;
  drones: SimulatedDrone[];
  message: string;
}

/** Legacy Phase 3 stub response from `/api/video/status`. Live media uses `/api/analysis/jobs/*`. */
export interface VideoStatusResponse {
  mode: string;
  ready: boolean;
  uploaded_files: string[];
  message: string;
}

/** Legacy Phase 3 stub response from `/api/detections`. Object localization is not yet implemented. */
export interface DetectionRecord {
  id?: string;
  [key: string]: unknown;
}

export interface DetectionsResponse {
  count: number;
  detections: DetectionRecord[];
  message: string;
}

// ---------------------------------------------------------------------------
// Missions (`/api/missions`)
// ---------------------------------------------------------------------------

export type MissionType =
  | "Search & Rescue"
  | "Disaster Assessment"
  | "Infrastructure Inspection"
  | "Aerial Mapping"
  | "Situational Awareness";

export type MissionPriority = "Low" | "Medium" | "High" | "Critical";

export type MissionStatus =
  | "Draft"
  | "Planned"
  | "Ready"
  | "In Progress"
  | "Completed"
  | "Cancelled";

export interface MissionReadiness {
  is_ready: boolean;
  missing_requirements: string[];
}

export interface MissionEvent {
  event: "created" | "edited" | "status_changed";
  timestamp: string;
  status: MissionStatus;
  previous_status?: MissionStatus | null;
}

export interface GeoJsonPolygonGeometry {
  type: "Polygon";
  coordinates: number[][][];
}

export interface GeoJsonPolygonFeature {
  type: "Feature";
  properties: Record<string, unknown>;
  geometry: GeoJsonPolygonGeometry;
}

export interface SearchAreaSummary {
  geometry_type: string;
  vertex_count: number;
  area_km2: number;
  perimeter_km: number;
  centroid: [number, number];
  bounding_box: [number, number, number, number];
}

export interface MissionRecord {
  mission_id: string;
  name: string;
  description: string;
  mission_type: MissionType;
  objective: string;
  priority: MissionPriority;
  search_area: GeoJsonPolygonFeature | GeoJsonPolygonGeometry | null;
  search_area_summary: SearchAreaSummary | null;
  status: MissionStatus;
  created_at: string;
  updated_at: string;
  metadata: Record<string, unknown>;
  history: MissionEvent[];
  readiness: MissionReadiness;
  allowed_transitions: MissionStatus[];
}

export interface MissionRegistryResponse {
  count: number;
  persistence: "in-memory" | "sqlite";
  is_simulated: true;
  missions: MissionRecord[];
}

export interface MissionCreatePayload {
  name: string;
  description?: string;
  mission_type: MissionType;
  objective: string;
  priority?: MissionPriority;
  search_area?: GeoJsonPolygonFeature | GeoJsonPolygonGeometry | null;
  metadata?: Record<string, unknown>;
}

export interface MissionUpdatePayload {
  name?: string;
  description?: string;
  mission_type?: MissionType;
  objective?: string;
  priority?: MissionPriority;
  search_area?: GeoJsonPolygonFeature | GeoJsonPolygonGeometry | null;
  clear_search_area?: boolean;
  metadata?: Record<string, unknown>;
}

export interface MissionListFilters {
  status?: MissionStatus;
  mission_type?: MissionType;
  priority?: MissionPriority;
  q?: string;
}

export interface MissionDeleteResponse {
  deleted: boolean;
  mission_id: string;
}

// ---------------------------------------------------------------------------
// Virtual Fleet (`/api/fleet`)
// ---------------------------------------------------------------------------

export interface VirtualUAV {
  uav_id: string;
  display_name: string;
  available: boolean;
  status: "Idle";
  battery_pct: number;
  created_at: string;
  updated_at: string;
}

export interface FleetOverview {
  is_simulated: true;
  label: "[SIM]";
  total_count: number;
  available_count: number;
  assigned_count: number;
  max_size: number;
  uavs: VirtualUAV[];
}

export interface FleetNamePayload {
  display_name: string;
}

export interface FleetResizePayload {
  target_size: number;
  remove_ids?: string[];
}

// ---------------------------------------------------------------------------
// Coordination (`/api/coordination`)
// ---------------------------------------------------------------------------

export type AssignmentExample =
  | "Manual assignment"
  | "Fictional briefing"
  | "Fictional report review";

export type RemovalReason =
  | "Manual removal"
  | "Mission cancelled"
  | "Mission completed"
  | "Mission deleted"
  | "UAV removed";

export interface AssignmentRequestPayload {
  uav_id: string;
  mission_id: string;
  example?: AssignmentExample;
}

export interface AssignmentRecord {
  uav_id: string;
  mission_id: string;
  example: AssignmentExample;
  assignment_id: string;
  assigned_at: string;
  label: "[SIM]";
}

export interface AssignmentView extends AssignmentRecord {
  activity: string;
}

export interface MissionAssociationOption {
  mission_id: string;
  name: string;
  mission_type: MissionType;
}

export interface AssignmentEvent {
  event_id: string;
  timestamp: string;
  uav_id: string;
  assignment_id: string;
  mission_id: string;
  action: "Assigned" | "Unassigned";
  reason: AssignmentExample | RemovalReason;
}

export interface CoordinationSnapshot {
  label: "[SIM]";
  fleet: FleetOverview;
  missions: MissionAssociationOption[];
  assignments: AssignmentView[];
  history: AssignmentEvent[];
  examples: AssignmentExample[];
}

export interface SequentialAssignmentFailure {
  uav_id: string;
  error: string;
  status?: number;
}

export interface SequentialAssignmentBatchResult {
  succeeded: AssignmentRecord[];
  failed: SequentialAssignmentFailure[];
}

// ---------------------------------------------------------------------------
// Fictional Coverage Boards (`/api/coverage`)
// ---------------------------------------------------------------------------

export type CoverageLayout = "square" | "polygon";
export type CoverageScenarioId = "square-demo" | "polygon-demo";

export interface CoverageAssociation {
  uav_id: string;
  assignment_id: string;
  source: "manual" | "scenario";
}

export interface CoverageRegionView {
  region_id: string;
  vertices: Array<[number, number]>;
  association: CoverageAssociation | null;
  visited: boolean;
}

export interface CoverageScenario {
  scenario_id: CoverageScenarioId;
  name: string;
  layout: CoverageLayout;
  required_uavs: number;
  slot_regions: string[];
  visited_regions: string[];
}

export interface ScenarioPreview extends CoverageScenario {
  preview_regions: CoverageRegionView[];
}

export type CoverageEligibility =
  | "eligible"
  | "already associated with another mission"
  | "no mission association"
  | "unavailable";

export interface CoverageUAV {
  uav_id: string;
  display_name: string;
  eligibility: CoverageEligibility;
  region_id: string | null;
}

export interface CoverageSummary {
  total: number;
  associated: number;
  unassociated: number;
  participating_uavs: number;
  visited: number;
  remaining: number;
  coverage_percent: number;
}

export interface CoverageSnapshot {
  label: "[SIM]";
  coordinate_space: "fictional diagram units";
  mission_id: string;
  writable: boolean;
  layout: CoverageLayout;
  scenario: CoverageScenario | null;
  regions: CoverageRegionView[];
  uavs: CoverageUAV[];
  summary: CoverageSummary;
}

// ---------------------------------------------------------------------------
// Simulation, Incidents & Safety (`/api/simulation`)
// ---------------------------------------------------------------------------

export type SimulationAction = "start" | "pause" | "resume" | "stop" | "reset";
export type SimulationStatus =
  | "ready"
  | "running"
  | "paused"
  | "stopped"
  | "finished";

export type SimulationEventKind =
  | "configured"
  | "started"
  | "paused"
  | "resumed"
  | "stopped"
  | "reset"
  | "speed_changed"
  | "activity_changed"
  | "region_visited"
  | "finished";

export type SimulationActivity =
  | "Fictional briefing"
  | "Fictional review"
  | "Fictional review complete";

export interface SimulationCreatePayload {
  mission_id: string;
  uav_ids: string[];
  speed?: number;
}

export interface SimulationParticipant {
  uav_id: string;
  assignment_id: string;
  region_id: string;
}

export interface ClockFrame {
  elapsed_seconds: number;
  duration_seconds: number;
  speed: number;
  timestamp: string;
}

export interface SimulationFrame {
  label: "[SIM]";
  coordinate_space: "fictional diagram units";
  session_id: string;
  mission_id: string;
  status: SimulationStatus;
  epoch: number;
  clock: ClockFrame;
}

export interface SimulationState extends SimulationFrame {
  layout: CoverageLayout;
  participants: SimulationParticipant[];
  allowed_actions: SimulationAction[];
}

export interface MovementSample {
  elapsed_seconds: number;
  timestamp: string;
  position: [number, number];
  altitude_m: number;
  speed_mps: number;
  battery_percent: number;
  activity: SimulationActivity;
}

export interface TelemetrySample extends MovementSample {
  mission_id: string;
  uav_id: string;
  region_id: string;
  communication: "available" | "interrupted" | "restored";
  battery_warning: "low" | "critical" | null;
  position_uncertain: boolean;
  sensor_unavailable: boolean;
  maintenance_required: boolean;
  system_fault: boolean;
}

export interface TelemetryFrame extends SimulationFrame {
  uavs: TelemetrySample[];
}

export interface MovementTrack {
  uav_id: string;
  region_id: string;
  samples: MovementSample[];
}

export interface MovementFrame extends SimulationFrame {
  tracks: MovementTrack[];
}

export interface RegionProgress {
  region_id: string;
  uav_id: string | null;
  visited: boolean;
}

export interface CoverageFrame extends SimulationFrame {
  regions: RegionProgress[];
  visited: number;
  remaining: number;
  coverage_percent: number;
}

export interface SimulationEvent {
  sequence: number;
  kind: SimulationEventKind;
  elapsed_seconds: number;
  timestamp: string;
  uav_id?: string | null;
  region_id?: string | null;
  activity?: SimulationActivity | null;
  speed?: number | null;
}

export interface HistoryFrame extends SimulationFrame {
  events: SimulationEvent[];
  history_limit: number;
}

export type IncidentCategory =
  | "low_battery"
  | "critical_battery"
  | "communication_interruption"
  | "gps_unavailable"
  | "equipment_fault"
  | "sensor_unavailable"
  | "adverse_weather"
  | "system_fault";

export type IncidentSeverity = "warning" | "critical";
export type IncidentStatus = "active" | "acknowledged" | "resolved";

export interface IncidentCreatePayload {
  epoch: number;
  category: IncidentCategory;
  uav_id?: string | null;
  request_id?: string | null;
}

export interface IncidentEvent {
  label: "[SIM]";
  sequence: number;
  incident_id: string;
  kind: "occurred" | "acknowledged" | "resolved";
  elapsed_seconds: number;
  timestamp: string;
  source: "manual" | "scripted";
}

export interface IncidentRecord {
  label: "[SIM]";
  incident_id: string;
  session_id: string;
  epoch: number;
  uav_id: string | null;
  category: IncidentCategory;
  severity: IncidentSeverity;
  description: string;
  status: IncidentStatus;
  source: "manual" | "scripted";
  script_key?: string | null;
  occurrence: IncidentEvent;
  acknowledgement?: IncidentEvent | null;
  resolution?: IncidentEvent | null;
}

export interface IncidentCounts {
  total: number;
  active: number;
  acknowledged: number;
  resolved: number;
}

export interface IncidentSummary extends SimulationFrame {
  counts: IncidentCounts;
}

export interface IncidentList extends IncidentSummary {
  incidents: IncidentRecord[];
}

export interface IncidentHistory extends SimulationFrame {
  events: IncidentEvent[];
}

export type SafetyPresetId =
  | "battery_warning"
  | "charging_status"
  | "communication_restoration"
  | "position_uncertainty"
  | "equipment_maintenance"
  | "sensor_availability"
  | "weather_advisory"
  | "system_fault";

export type SafetyDemoStatus = "running" | "completed" | "interrupted";

export interface SafetyPreset {
  label: "[SIM]";
  preset_id: SafetyPresetId;
  categories: IncidentCategory[];
  advisory: string;
  observation: string;
  outcome: string;
  duration_seconds: number;
}

export interface SafetyStartPayload {
  epoch: number;
  incident_id: string;
  preset_id: SafetyPresetId;
}

export interface SafetyEvent {
  label: "[SIM]";
  demonstration_id: string;
  kind: "started" | "observation" | "completed" | "interrupted";
  source: "operator" | "authored" | "playback";
  elapsed_seconds: number;
  timestamp: string;
  message: string;
}

export interface SafetyDemonstration {
  label: "[SIM]";
  demonstration_id: string;
  session_id: string;
  incident_id: string;
  epoch: number;
  preset_id: SafetyPresetId;
  status: SafetyDemoStatus;
  started: SafetyEvent;
  observation?: SafetyEvent | null;
  ended?: SafetyEvent | null;
  outcome?: string | null;
}

export interface SafetySummary extends SimulationFrame {
  total: number;
  running: number;
  completed: number;
  interrupted: number;
}

export interface SafetyList extends SafetySummary {
  demonstrations: SafetyDemonstration[];
}

export interface SafetyReview {
  label: "[SIM]";
  incident: IncidentRecord;
  advisories: SafetyPreset[];
  demonstrations: SafetyDemonstration[];
}

export interface SimulationSnapshot {
  state: SimulationState;
  telemetry: TelemetryFrame;
  movement: MovementFrame;
  coverage: CoverageFrame;
  history: HistoryFrame;
  incidents: IncidentSummary;
  safety: SafetySummary;
}

export interface SavedConfiguration {
  layout: CoverageLayout;
  participants: SimulationParticipant[];
  speed: number;
  epoch: number;
  origin: string;
}

export interface ArchivedRun {
  label: "[SIM]";
  session_id: string;
  mission_id: string;
  configuration: SavedConfiguration;
  status: "running" | "paused" | "stopped" | "finished";
  disposition: "recorded" | "reset" | "removed" | "interrupted";
  elapsed_seconds: number;
  timestamp: string;
  visited_regions: string[];
  coverage_percent: number;
  incidents: IncidentRecord[];
  incident_history: IncidentEvent[];
  demonstrations: SafetyDemonstration[];
  playback_events: SimulationEvent[];
}

// ---------------------------------------------------------------------------
// Environmental AI Media, Jobs & Analysis History (`/api/images`, `/api/video`, `/api/analysis/*`)
// ---------------------------------------------------------------------------

export interface ModelInfo {
  name: string;
  version: string;
  sha256: string;
  execution_provider: string;
  model_id?: string | null;
}

export interface ModelReadiness {
  status: "ready";
  model: ModelInfo;
}

export type ModelTask = "classification" | "segmentation";
export type ModelLifecycle = "baseline" | "experimental" | "awaiting_validation";
export type ModelAvailability =
  | "operational"
  | "unchecked"
  | "missing_assets"
  | "corrupt_assets"
  | "unsupported_runtime"
  | "unavailable"
  | "busy";
export type ModelOutputSchema =
  | "ranked_classification_v1"
  | "semantic_segmentation_v1";

export interface ModelAsset {
  filename: string;
  bytes: number;
  sha256: string;
}

export interface ModelDescriptor {
  identity: ModelInfo;
  task: ModelTask;
  runtime: string;
  input: string;
  output_schema: ModelOutputSchema;
  output: string;
  media_types: string[];
  label_vocabulary: string;
  asset_location: string;
  assets: ModelAsset[];
  provenance: string;
  license: string;
  validation: ModelLifecycle;
  limitations: string[];
}

export interface DiscoveredModel {
  descriptor: ModelDescriptor;
  availability: ModelAvailability;
  code?: string | null;
  message?: string | null;
  ready_media_types: string[];
}

export interface PlannedCapability {
  task: ModelTask;
  name: string;
  output_schema: ModelOutputSchema;
  availability: "planned";
}

export interface ModelCatalog {
  default_model_id: string | null;
  models: DiscoveredModel[];
  planned: PlannedCapability[];
}

export interface MediaLimits {
  image_bytes: number;
  video_bytes: number;
  video_duration_seconds: number;
  video_samples: number;
  video_decode_frames: number;
  video_timeout_seconds: number;
  reserve_bytes: number;
  water_video_samples: number;
}

export interface ImageMetadata {
  format: "JPEG" | "PNG";
  width: number;
  height: number;
  bytes: number;
}

export interface Prediction {
  class_id: string;
  label: string;
  score: number;
}

export interface ImageResult {
  analysis_id: string;
  status: "completed";
  kind: "image_classification";
  is_simulated: false;
  model: ModelInfo;
  image: ImageMetadata;
  predictions: Prediction[];
  preprocessing_ms: number;
  inference_ms: number;
  total_ms: number;
  limitations: string[];
}

export interface VideoMetadata {
  container: "MP4" | "WebM";
  codec: string;
  width: number;
  height: number;
  duration_seconds: number;
  bytes: number;
}

export interface VideoFrameResult {
  timestamp_seconds: number;
  predictions: Prediction[];
}

export interface LabelFrequency {
  class_id: string;
  label: string;
  sampled_frames_as_top_label: number;
}

export interface VideoResult {
  analysis_id: string;
  status: "completed";
  kind: "video_frame_classification";
  is_simulated: false;
  model: ModelInfo;
  video: VideoMetadata;
  interval_seconds: number;
  sampled_frames: number;
  analyzed_frames: number;
  frames: VideoFrameResult[];
  top_label_summary: LabelFrequency[];
  decoding_ms: number;
  preprocessing_ms: number;
  inference_ms: number;
  total_ms: number;
  temporary_bytes: number;
  limitations: string[];
}

export interface BinaryMask {
  width: number;
  height: number;
  encoding: "png_base64";
  positive_class: "visible_water";
  data: string;
}

export interface MaskPreview {
  width: number;
  height: number;
  encoding: "jpeg_base64";
  data: string;
}

export interface WaterResult {
  analysis_id: string;
  kind: "water_segmentation";
  status: "completed";
  is_simulated: false;
  validation: "experimental";
  model: ModelInfo;
  image: ImageMetadata;
  mask: BinaryMask;
  preview?: MaskPreview | null;
  inference_ms: number;
  total_ms: number;
  limitations: string[];
}

export interface WaterVideoFrame {
  timestamp_seconds: number;
  mask: BinaryMask;
  preview?: MaskPreview | null;
}

export interface WaterVideoResult {
  analysis_id: string;
  kind: "video_water_segmentation";
  status: "completed";
  is_simulated: false;
  validation: "experimental";
  model: ModelInfo;
  video: VideoMetadata;
  interval_seconds: number;
  analyzed_frames: number;
  sample_limit: number;
  frames: WaterVideoFrame[];
  inference_ms: number;
  total_ms: number;
  limitations: string[];
}

export type MediaAnalysisResult =
  | ImageResult
  | VideoResult
  | WaterResult
  | WaterVideoResult;

export type JobState =
  | "queued"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled";

export type JobStage = "waiting" | "classifying" | "archiving" | "finished";

export interface JobError {
  code: string;
  message: string;
  status: number;
}

export interface JobProgress {
  stage: JobStage;
  uploaded_bytes: number;
  classified_units: number;
  total_units: number | null;
  elapsed_seconds?: number | null;
}

export interface JobStatus {
  job_id: string;
  media_type: "image" | "video";
  state: JobState;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  finished_at: string | null;
  model: ModelInfo | null;
  progress: JobProgress;
  archive_requested: boolean;
  cancellation_requested: boolean;
  error: JobError | null;
  revision: number;
}

export interface JobResult {
  job_id: string;
  archived: boolean;
  result: MediaAnalysisResult;
}

export interface ProgressiveFrame extends VideoFrameResult {
  job_id: string;
  sequence: number;
  processed_at: string;
  model: ModelInfo;
  provenance: "sampled_video_classification";
  is_simulated: false;
}

export interface ProgressiveWaterFrame extends WaterVideoFrame {
  job_id: string;
  sequence: number;
  processed_at: string;
  model: ModelInfo;
  provenance: "sampled_video_water_segmentation";
  is_simulated: false;
}

export type PublishedFrame = ProgressiveFrame | ProgressiveWaterFrame;

export interface FramePage {
  job_id: string;
  state: JobState;
  revision: number;
  total_available: number;
  next_after_sequence: number;
  has_more: boolean;
  frames: PublishedFrame[];
}

export interface RankedLabelStats {
  class_id: string;
  label: string;
  count: number;
  fraction_of_ranked_samples: number;
  mean_score: number;
}

export interface RankedObservation {
  sample_number: number;
  timestamp_seconds: number;
  first_prediction: Prediction;
}

export interface VideoSummary {
  completeness: "partial" | "complete" | "incomplete";
  model: ModelInfo | null;
  classified_samples: number;
  ranked_samples: number;
  first_timestamp_seconds: number | null;
  last_timestamp_seconds: number | null;
  duration_seconds: number | null;
  processing_ms: number | null;
  first_ranked_labels: RankedLabelStats[];
  highest_scoring_observations: RankedObservation[];
}

export interface JobVideoSummary {
  job_id: string;
  state: JobState;
  revision: number;
  summary: VideoSummary;
}

export type AnalysisKind =
  | "image_classification"
  | "video_frame_classification";

export interface AnalysisSummary {
  analysis_id: string;
  mission_id: string | null;
  recorded_at: string;
  media_sha256: string;
  kind: AnalysisKind;
  schema_version: 1;
  is_simulated: false;
  model: ModelInfo;
  width: number;
  height: number;
  upload_bytes: number;
  processing_ms: number;
  top_prediction?: Prediction | null;
  sampled_frames?: number | null;
  top_label_summary?: LabelFrequency[] | null;
}

export interface AnalysisEntry {
  summary: AnalysisSummary;
  result: ImageResult | VideoResult;
}

export interface AnalysisPage {
  items: AnalysisSummary[];
  next_offset: number | null;
}

// ---------------------------------------------------------------------------
// GIS Extension Contracts (`/api/missions/{mission_id}/...`, `/api/fictional-configuration-presets`)
// ---------------------------------------------------------------------------

export type GisResourceType = "area" | "task" | "proposal";

export type GisTaskStatus = "draft" | "ready" | "completed" | "cancelled";

export type GisProposalStatus = "draft" | "reviewed" | "approved" | "abandoned";

export type GisProposalTransitionStatus = "reviewed" | "abandoned";

export type GisLonLatPair = [number, number];

export interface GisPolygonGeometry {
  type: "Polygon";
  coordinates: GisLonLatPair[][];
}

export interface GisPaginationParams {
  limit?: number;
  cursor?: string | null;
}

export interface GisPage<T> {
  items: T[];
  next_cursor: string | null;
}

export interface GisRecordBase {
  id: string;
  mission_id: string;
  revision: number;
  created_at: string;
  updated_at: string;
}

export interface GisSimulationMeta {
  is_simulated: true;
  label: "[SIM]";
}

export interface GisMissionBoundaryRevision {
  current_boundary_revision: number;
}

export interface GisReviewArea
  extends GisRecordBase,
    GisMissionBoundaryRevision {
  name: string;
  notes: string | null;
  geometry: GisPolygonGeometry;
  boundary_revision: number;
  boundary_stale: boolean;
}

export interface GisReviewAreaCreatePayload {
  name: string;
  notes?: string | null;
  geometry: GisPolygonGeometry;
  expected_boundary_revision: number;
}

export interface GisReviewAreaPatchPayload {
  expected_revision: number;
  expected_boundary_revision: number;
  name?: string;
  notes?: string | null;
  geometry?: GisPolygonGeometry;
}

export interface GisTaskSelection {
  uav_id: string;
  assignment_id: string;
}

export interface GisTaskAssociation extends GisTaskSelection {
  created_at: string;
}

export interface GisTask extends GisRecordBase, GisSimulationMeta {
  title: string;
  description: string | null;
  status: GisTaskStatus;
  associations: GisTaskAssociation[];
  source_proposal_id: string | null;
}

export interface GisTaskCreatePayload {
  title: string;
  description?: string | null;
}

export interface GisTaskPatchPayload {
  expected_revision: number;
  title?: string;
  description?: string | null;
}

export interface GisTaskStatusPayload {
  expected_revision: number;
  status: GisTaskStatus;
}

export interface GisTaskAssociationPutPayload {
  expected_revision: number;
  assignment_id: string;
}

export interface GisPreset extends GisSimulationMeta {
  id: string;
  version: number;
  title: string;
  items: GisTaskCreatePayload[];
}

export interface GisPresetCatalog {
  items: GisPreset[];
}

export interface GisProposalItem extends GisTaskCreatePayload {
  item_id: string;
  selections: GisTaskSelection[];
}

export interface GisProposal extends GisRecordBase, GisSimulationMeta {
  preset_id: string;
  preset_version: number;
  status: GisProposalStatus;
  items: GisProposalItem[];
  reviewed_at: string | null;
  approved_at: string | null;
}

export interface GisProposalCreatePayload {
  preset_id: string;
  preset_version: number;
}

export interface GisProposalPatchPayload {
  expected_revision: number;
  items: GisProposalItem[];
}

export interface GisProposalStatusPayload {
  expected_revision: number;
  status: GisProposalTransitionStatus;
}

export interface GisProposalApprovePayload {
  expected_revision: number;
  confirm: true;
}

export interface GisProposalApprovalResult extends GisSimulationMeta {
  proposal_id: string;
  mission_id: string;
  approved_from_revision: number;
  revision: number;
  approved_at: string;
  tasks: GisTask[];
}

export interface GisTombstoneSnapshot {
  deleted: true;
}

export type GisRevisionSnapshot =
  | GisReviewArea
  | GisTask
  | GisProposal
  | GisTombstoneSnapshot;

export interface GisRevisionEntry {
  resource_type: GisResourceType;
  resource_id: string;
  revision: number;
  operation: string;
  recorded_at: string;
  snapshot: GisRevisionSnapshot;
}
