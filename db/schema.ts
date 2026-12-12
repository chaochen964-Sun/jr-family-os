import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const timestamps = {
  createdAt: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
  updatedAt: text("updated_at").notNull().$defaultFn(() => new Date().toISOString()),
};

// Private AI call reservations. Generated text is retained only after explicit save.
export const aiReportRuns = sqliteTable("ai_report_runs", {
  id: text("id").primaryKey(), ownerEmail: text("owner_email").notNull(),
  kind: text("kind").notNull(), scopeKey: text("scope_key").notNull(),
  sourceHash: text("source_hash").notNull(), sourceVersion: integer("source_version").notNull(),
  model: text("model").notNull(), status: text("status").notNull(),
  chargeMicros: integer("charge_micros").notNull(), budgetMonth: text("budget_month").notNull(),
  budgetDay: text("budget_day").notNull(), outputHash: text("output_hash"),
  savedText: text("saved_text"), savedAt: text("saved_at"),
  createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull(),
}, t => [index("idx_ai_runs_owner_month").on(t.ownerEmail, t.budgetMonth), index("idx_ai_runs_owner_scope").on(t.ownerEmail, t.kind, t.scopeKey, t.savedAt)]);

// Separate, owner-private memories. Partial dates retain their explicit precision
// in structured content; no health or agenda record is created or changed.
export const familyMilestones = sqliteTable("family_milestones", {
  ownerEmail: text("owner_email").notNull(), id: text("id").notNull(),
  version: integer("version").notNull(), contentJson: text("content_json").notNull(),
  mutationId: text("mutation_id").notNull(), createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(), deletedAt: text("deleted_at"),
}, t => [primaryKey({ columns: [t.ownerEmail, t.id] })]);

// Calendar symbols are personal annotations, not tasks or booking records.
export const calendarIconMeanings = sqliteTable("calendar_icon_meanings", {
  ownerEmail: text("owner_email").notNull(), iconKey: text("icon_key").notNull(),
  label: text("label").notNull(), version: integer("version").notNull(), updatedAt: text("updated_at").notNull(),
}, t => [primaryKey({columns: [t.ownerEmail, t.iconKey]})]);
export const calendarIconDays = sqliteTable("calendar_icon_days", {
  ownerEmail: text("owner_email").notNull(), day: text("day").notNull(), iconKey: text("icon_key").notNull(),
  createdAt: text("created_at").notNull(),
}, t => [primaryKey({columns: [t.ownerEmail, t.day, t.iconKey]})]);

// Owner-private operational inbox. Source content is evidence, never executable instructions.
export const opsSources = sqliteTable("ops_sources", {
  id: text("id").primaryKey(), ownerEmail: text("owner_email").notNull(),
  provider: text("provider").notNull(), label: text("label").notNull(),
  feedUrl: text("feed_url"), lastSyncedAt: text("last_synced_at"),
  status: text("status").notNull().default("needs_setup"),
  detail: text("detail"), enabled: integer("enabled").notNull().default(1),
}, t => [index("idx_ops_sources_owner").on(t.ownerEmail)]);

export const opsItems = sqliteTable("ops_items", {
  id: text("id").primaryKey(), sourceId: text("source_id").notNull().references(() => opsSources.id),
  ownerEmail: text("owner_email").notNull(), externalId: text("external_id").notNull(),
  title: text("title").notNull(), body: text("body").notNull(), occurredAt: text("occurred_at").notNull(),
  kind: text("kind").notNull(), status: text("status").notNull().default("new"),
  nextStep: text("next_step").notNull().default(""), dueAt: text("due_at"),
  endAt: text("end_at"), sourceUrl: text("source_url"),
  updatedAt: text("updated_at").notNull(),
}, t => [uniqueIndex("idx_ops_items_source_external").on(t.sourceId,t.externalId), index("idx_ops_items_owner_status_date").on(t.ownerEmail,t.status,t.occurredAt)]);

// Identity-only deletion markers prevent sync/retries from restoring removed content.
export const opsDeletedItems = sqliteTable("ops_deleted_items", {
  id: text("id").primaryKey(), ownerEmail: text("owner_email").notNull(),
  sourceId: text("source_id").notNull(), externalId: text("external_id").notNull(),
}, t => [uniqueIndex("idx_ops_deleted_source_external").on(t.sourceId, t.externalId)]);

// Scratch notes stay outside the operational inbox until explicitly converted.
export const opsNotes = sqliteTable("ops_notes", {
  id: text("id").primaryKey(), ownerEmail: text("owner_email").notNull(),
  title: text("title").notNull().default(""), body: text("body").notNull(),
  kind: text("kind", { enum: ["note", "weekly_report"] }).notNull().default("note"),
  version: integer("version").notNull().default(1),
  taskId: text("task_id").references(() => opsItems.id),
  ...timestamps,
}, t => [index("idx_ops_notes_owner_updated").on(t.ownerEmail, t.updatedAt, t.id)]);

// Identity and privacy boundary. Every domain record belongs to a workspace/module.
// Monthly manual ledger: immutable, structured revisions; no legacy balance seeding.
export const financeMonths = sqliteTable("finance_months", {
  id: text("id").primaryKey(), ownerEmail: text("owner_email").notNull(), month: text("month").notNull(),
  version: integer("version").notNull().default(0), revisionId: text("revision_id"), updatedAt: text("updated_at").notNull(),
}, t => [uniqueIndex("idx_finance_month_owner").on(t.ownerEmail, t.month)]);

export const financeRevisions = sqliteTable("finance_revisions", {
  id: text("id").primaryKey(), monthId: text("month_id").notNull().references(() => financeMonths.id),
  version: integer("version").notNull(), snapshotDate: text("snapshot_date").notNull(),
  reviewed: integer("reviewed").notNull().default(0), note: text("note").notNull().default(""),
  payloadHash: text("payload_hash").notNull(), createdAt: text("created_at").notNull(),
}, t => [uniqueIndex("idx_finance_revision_version").on(t.monthId, t.version)]);

export const financeEntries = sqliteTable("finance_entries", {
  id: text("id").primaryKey(), revisionId: text("revision_id").notNull().references(() => financeRevisions.id),
  itemKey: text("item_key").notNull(), category: text("category").notNull(), name: text("name").notNull(),
  amountCents: integer("amount_cents"), mortgageCents: integer("mortgage_cents"), valuationDate: text("valuation_date"), position: integer("position").notNull(),
}, t => [uniqueIndex("idx_finance_entry_revision_key").on(t.revisionId, t.itemKey)]);

// Annual personal tax inputs stay separate from monthly balance snapshots.
export const taxRecords = sqliteTable("tax_records", {
  id: text("id").primaryKey(), ownerEmail: text("owner_email").notNull(), year: text("year").notNull(), person: text("person").notNull(),
  version: integer("version").notNull().default(0), revisionId: text("revision_id"), updatedAt: text("updated_at").notNull(),
}, t => [uniqueIndex("idx_tax_record_owner_year_person").on(t.ownerEmail,t.year,t.person)]);
export const taxRevisions = sqliteTable("tax_revisions", {
  id: text("id").primaryKey(), recordId: text("record_id").notNull().references(() => taxRecords.id), version: integer("version").notNull(),
  residency: text("residency").notNull(), medicare: text("medicare").notNull(),
  grossCents: integer("gross_cents"), salaryCents: integer("salary_cents"), rfbaCents: integer("rfba_cents"), withheldCents: integer("withheld_cents"),
  reviewed: integer("reviewed").notNull().default(0), note: text("note").notNull().default(""), payloadHash: text("payload_hash").notNull(), createdAt: text("created_at").notNull(),
}, t => [uniqueIndex("idx_tax_revision_version").on(t.recordId,t.version)]);
export const taxEntries = sqliteTable("tax_entries", {
  id: text("id").primaryKey(), revisionId: text("revision_id").notNull().references(() => taxRevisions.id), itemKey: text("item_key").notNull(),
  category: text("category").notNull(), name: text("name").notNull(), amountCents: integer("amount_cents"), position: integer("position").notNull(),
}, t => [uniqueIndex("idx_tax_entry_revision_key").on(t.revisionId,t.itemKey)]);

export const workspaces = sqliteTable("workspaces", {
  id: text("id").primaryKey(), name: text("name").notNull(), ownerUserId: text("owner_user_id").notNull(), ...timestamps,
}, t => [uniqueIndex("idx_workspaces_owner_name").on(t.ownerUserId, t.name)]);

export const modules = sqliteTable("modules", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id),
  key: text("key", { enum: ["today", "projects", "network", "business", "finance", "health", "knowledge", "chief"] }).notNull(),
  name: text("name").notNull(), sensitivity: text("sensitivity", { enum: ["standard", "private", "restricted"] }).notNull().default("private"), ...timestamps,
}, t => [uniqueIndex("idx_modules_workspace_key").on(t.workspaceId, t.key)]);

export const moduleMembers = sqliteTable("module_members", {
  id: text("id").primaryKey(), moduleId: text("module_id").notNull().references(() => modules.id),
  userId: text("user_id").notNull(), role: text("role", { enum: ["owner", "editor", "viewer"] }).notNull(), ...timestamps,
}, t => [uniqueIndex("idx_module_members_module_user").on(t.moduleId, t.userId)]);

export const files = sqliteTable("files", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id),
  ownerUserId: text("owner_user_id").notNull(), objectKey: text("object_key").notNull(), filename: text("filename").notNull(), mimeType: text("mime_type"), bytes: integer("bytes"), status: text("status").notNull().default("ready"), ...timestamps,
}, t => [index("idx_files_module_created").on(t.moduleId, t.createdAt), uniqueIndex("idx_files_object_key").on(t.objectKey)]);

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id),
  name: text("name").notNull(), objective: text("objective"), status: text("status").notNull().default("active"), roiScore: real("roi_score"), ownerUserId: text("owner_user_id").notNull(), ...timestamps,
}, t => [index("idx_projects_workspace_status").on(t.workspaceId, t.status)]);

export const tasks = sqliteTable("tasks", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id), projectId: text("project_id").references(() => projects.id),
  title: text("title").notNull(), notes: text("notes"), bucket: text("bucket", { enum: ["must_do", "waiting", "ai_can_handle", "weekly_priority", "later"] }).notNull().default("later"),
  status: text("status", { enum: ["open", "doing", "done", "cancelled"] }).notNull().default("open"), priority: integer("priority").notNull().default(2),
  dueAt: text("due_at"), waitingOnContactId: text("waiting_on_contact_id"), estimatedMinutes: integer("estimated_minutes"), actualMinutes: integer("actual_minutes"), aiEligible: integer("ai_eligible", { mode: "boolean" }).notNull().default(false), roiScore: real("roi_score"), ownerUserId: text("owner_user_id").notNull(), ...timestamps,
}, t => [index("idx_tasks_workspace_bucket_status").on(t.workspaceId, t.bucket, t.status), index("idx_tasks_due_status").on(t.dueAt, t.status), index("idx_tasks_project").on(t.projectId)]);

// Coordinated work is modelled as a dependency graph, not a flat checklist.
export const taskDependencies = sqliteTable("task_dependencies", {
  taskId: text("task_id").notNull().references(() => tasks.id),
  dependsOnTaskId: text("depends_on_task_id").notNull().references(() => tasks.id),
  kind: text("kind", { enum: ["finish_to_start", "approval", "information"] }).notNull().default("finish_to_start"),
  createdAt: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
}, t => [uniqueIndex("idx_task_dependencies_pair").on(t.taskId, t.dependsOnTaskId)]);

export const projectParticipants = sqliteTable("project_participants", {
  id: text("id").primaryKey(), projectId: text("project_id").notNull().references(() => projects.id),
  contactId: text("contact_id"), organizationId: text("organization_id"), role: text("role").notNull(),
  confirmationStatus: text("confirmation_status").notNull().default("unconfirmed"), notes: text("notes"), ...timestamps,
}, t => [index("idx_project_participants_project").on(t.projectId, t.confirmationStatus)]);

// External sources are permissioned per module. Only normalized records enter the OS.
export const sourceConnections = sqliteTable("source_connections", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id),
  provider: text("provider", { enum: ["gmail", "apple_messages", "chatgpt_project", "calendar", "myduty", "airbnb", "booking_com", "ical_import", "manual"] }).notNull(), accountLabel: text("account_label"),
  status: text("status", { enum: ["connected", "needs_setup", "paused", "error"] }).notNull().default("needs_setup"), scopeJson: text("scope_json").notNull().default("{}"),
  lastSyncedAt: text("last_synced_at"), errorMessage: text("error_message"), ...timestamps,
}, t => [uniqueIndex("idx_source_connections_workspace_provider_module").on(t.workspaceId, t.provider, t.moduleId)]);

export const sourceRecords = sqliteTable("source_records", {
  id: text("id").primaryKey(), connectionId: text("connection_id").notNull().references(() => sourceConnections.id), projectId: text("project_id").references(() => projects.id),
  externalId: text("external_id").notNull(), recordType: text("record_type").notNull(), title: text("title"), occurredAt: text("occurred_at"),
  summary: text("summary"), metadataJson: text("metadata_json").notNull().default("{}"), privacyLevel: text("privacy_level").notNull().default("restricted"), ...timestamps,
}, t => [uniqueIndex("idx_source_records_connection_external").on(t.connectionId, t.externalId), index("idx_source_records_project_occurred").on(t.projectId, t.occurredAt)]);

// Network OS
export const organizations = sqliteTable("organizations", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), name: text("name").notNull(), type: text("type"), suburb: text("suburb"), website: text("website"), notes: text("notes"), ...timestamps,
}, t => [index("idx_organizations_workspace_name").on(t.workspaceId, t.name)]);

export const circles = sqliteTable("circles", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), name: text("name").notNull(), description: text("description"), color: text("color"), ...timestamps,
}, t => [uniqueIndex("idx_circles_workspace_name").on(t.workspaceId, t.name)]);

export const contacts = sqliteTable("contacts", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id), organizationId: text("organization_id").references(() => organizations.id),
  fullName: text("full_name").notNull(), preferredName: text("preferred_name"), role: text("role"), email: text("email"), phone: text("phone"), wechat: text("wechat"), suburb: text("suburb"), source: text("source"),
  relationshipStage: text("relationship_stage").default("new"), lastInteractionAt: text("last_interaction_at"), nextStep: text("next_step"), nextStepDueAt: text("next_step_due_at"), connectorScore: real("connector_score"), privateNotes: text("private_notes"), consentStatus: text("consent_status").notNull().default("unknown"), archivedAt: text("archived_at"), ...timestamps,
}, t => [index("idx_contacts_workspace_name").on(t.workspaceId, t.fullName), index("idx_contacts_next_step_due").on(t.workspaceId, t.nextStepDueAt), index("idx_contacts_last_interaction").on(t.workspaceId, t.lastInteractionAt)]);

export const contactCircles = sqliteTable("contact_circles", {
  contactId: text("contact_id").notNull().references(() => contacts.id), circleId: text("circle_id").notNull().references(() => circles.id), createdAt: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
}, t => [uniqueIndex("idx_contact_circles_pair").on(t.contactId, t.circleId)]);

export const labels = sqliteTable("labels", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id), name: text("name").notNull(), color: text("color"), requiresConsent: integer("requires_consent", { mode: "boolean" }).notNull().default(false), ...timestamps,
}, t => [uniqueIndex("idx_labels_module_name").on(t.moduleId, t.name)]);

export const contactLabels = sqliteTable("contact_labels", {
  contactId: text("contact_id").notNull().references(() => contacts.id), labelId: text("label_id").notNull().references(() => labels.id),
  authorizedBy: text("authorized_by"), authorizedAt: text("authorized_at"), expiresAt: text("expires_at"), createdAt: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
}, t => [uniqueIndex("idx_contact_labels_pair").on(t.contactId, t.labelId)]);

export const interactions = sqliteTable("interactions", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), contactId: text("contact_id").notNull().references(() => contacts.id),
  occurredAt: text("occurred_at").notNull(), channel: text("channel").notNull(), direction: text("direction"), summary: text("summary").notNull(), outcome: text("outcome"), nextStep: text("next_step"), fileId: text("file_id").references(() => files.id), createdBy: text("created_by").notNull(), ...timestamps,
}, t => [index("idx_interactions_contact_occurred").on(t.contactId, t.occurredAt)]);

export const events = sqliteTable("events", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), name: text("name").notNull(), startsAt: text("starts_at").notNull(), venue: text("venue"), objective: text("objective"), cost: real("cost"), revenue: real("revenue"), leadCount: integer("lead_count"), notes: text("notes"), ...timestamps,
}, t => [index("idx_events_workspace_starts").on(t.workspaceId, t.startsAt)]);

export const eventAttendees = sqliteTable("event_attendees", {
  eventId: text("event_id").notNull().references(() => events.id), contactId: text("contact_id").notNull().references(() => contacts.id), status: text("status").notNull(), followUpStatus: text("follow_up_status"), createdAt: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
}, t => [uniqueIndex("idx_event_attendees_pair").on(t.eventId, t.contactId)]);

// Business OS: one model for restaurants, food trucks, and short stays.
export const businessUnits = sqliteTable("business_units", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id), name: text("name").notNull(), type: text("type", { enum: ["restaurant", "food_truck", "short_stay"] }).notNull(), timezone: text("timezone").notNull().default("Australia/Brisbane"), active: integer("active", { mode: "boolean" }).notNull().default(true), ...timestamps,
}, t => [index("idx_business_units_workspace_active").on(t.workspaceId, t.active)]);

export const metricSnapshots = sqliteTable("metric_snapshots", {
  id: text("id").primaryKey(), businessUnitId: text("business_unit_id").notNull().references(() => businessUnits.id), periodStart: text("period_start").notNull(), periodEnd: text("period_end").notNull(), granularity: text("granularity").notNull().default("week"),
  revenue: real("revenue"), foodCost: real("food_cost"), labourCost: real("labour_cost"), platformFees: real("platform_fees"), wasteCost: real("waste_cost"), bookingRevenue: real("booking_revenue"), cleaningCost: real("cleaning_cost"), occupancyRate: real("occupancy_rate"), averageDailyRate: real("average_daily_rate"), source: text("source").notNull().default("manual"), importedAt: text("imported_at"), ...timestamps,
}, t => [uniqueIndex("idx_metrics_unit_period").on(t.businessUnitId, t.periodStart, t.granularity)]);

export const reservations = sqliteTable("reservations", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id), businessUnitId: text("business_unit_id").notNull().references(() => businessUnits.id),
  provider: text("provider", { enum: ["airbnb", "booking_com", "direct", "manual"] }).notNull(), externalId: text("external_id").notNull(), guestDisplayName: text("guest_display_name"), checkInAt: text("check_in_at").notNull(), checkOutAt: text("check_out_at").notNull(), status: text("status").notNull(), guestCount: integer("guest_count"), grossAmount: real("gross_amount"), payoutAmount: real("payout_amount"), currency: text("currency").default("AUD"), cleaningStatus: text("cleaning_status"), sourceUpdatedAt: text("source_updated_at"), ...timestamps,
}, t => [uniqueIndex("idx_reservations_provider_external").on(t.provider, t.externalId), index("idx_reservations_unit_checkin").on(t.businessUnitId, t.checkInAt)]);

export const calendarItems = sqliteTable("calendar_items", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id), connectionId: text("connection_id").references(() => sourceConnections.id), externalId: text("external_id"),
  title: text("title").notNull(), startsAt: text("starts_at").notNull(), endsAt: text("ends_at"), allDay: integer("all_day", { mode: "boolean" }).notNull().default(false), category: text("category", { enum: ["short_stay", "restaurant", "family", "health", "personal", "project"] }).notNull(), location: text("location"), status: text("status").notNull().default("confirmed"), linkedEntityType: text("linked_entity_type"), linkedEntityId: text("linked_entity_id"), ...timestamps,
}, t => [index("idx_calendar_items_workspace_start").on(t.workspaceId, t.startsAt), uniqueIndex("idx_calendar_items_connection_external").on(t.connectionId, t.externalId)]);

export const messageThreads = sqliteTable("message_threads", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id), connectionId: text("connection_id").notNull().references(() => sourceConnections.id), externalId: text("external_id").notNull(), displayName: text("display_name"), participantJson: text("participant_json").notNull().default("[]"), lastMessageAt: text("last_message_at"), summary: text("summary"), privacyLevel: text("privacy_level").notNull().default("restricted"), ...timestamps,
}, t => [uniqueIndex("idx_message_threads_connection_external").on(t.connectionId, t.externalId), index("idx_message_threads_workspace_last").on(t.workspaceId, t.lastMessageAt)]);

export const messageActionItems = sqliteTable("message_action_items", {
  id: text("id").primaryKey(), threadId: text("thread_id").notNull().references(() => messageThreads.id), sourceRecordId: text("source_record_id").references(() => sourceRecords.id), taskId: text("task_id").references(() => tasks.id), title: text("title").notNull(), proposedDueAt: text("proposed_due_at"), confidence: real("confidence"), reviewStatus: text("review_status", { enum: ["proposed", "accepted", "dismissed"] }).notNull().default("proposed"), ...timestamps,
}, t => [index("idx_message_actions_thread_review").on(t.threadId, t.reviewStatus)]);

export const anomalies = sqliteTable("anomalies", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), businessUnitId: text("business_unit_id").notNull().references(() => businessUnits.id), metricSnapshotId: text("metric_snapshot_id").references(() => metricSnapshots.id),
  metricKey: text("metric_key").notNull(), severity: text("severity", { enum: ["low", "medium", "high"] }).notNull(), title: text("title").notNull(), explanation: text("explanation").notNull(), baselineValue: real("baseline_value"), observedValue: real("observed_value"), estimatedImpact: real("estimated_impact"), status: text("status").notNull().default("open"), detectedAt: text("detected_at").notNull(), resolvedAt: text("resolved_at"), ...timestamps,
}, t => [index("idx_anomalies_workspace_status").on(t.workspaceId, t.status, t.severity)]);

export const weeklyReports = sqliteTable("weekly_reports", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), weekStart: text("week_start").notNull(), summary: text("summary").notNull(), decisionsJson: text("decisions_json").notNull().default("[]"), evidenceJson: text("evidence_json").notNull().default("[]"), generatedBy: text("generated_by").notNull(), status: text("status").notNull().default("draft"), ...timestamps,
}, t => [uniqueIndex("idx_weekly_reports_workspace_week").on(t.workspaceId, t.weekStart)]);

// Finance OS: three ledgers stay separate for bookkeeping and roll up for family planning.
export const financeLedgers = sqliteTable("finance_ledgers", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id), businessUnitId: text("business_unit_id").references(() => businessUnits.id),
  name: text("name").notNull(), type: text("type", { enum: ["family", "short_stay", "store"] }).notNull(), currency: text("currency").notNull().default("AUD"), status: text("status", { enum: ["setup", "active", "archived"] }).notNull().default("setup"), ownerUserId: text("owner_user_id").notNull(), ...timestamps,
}, t => [index("idx_finance_ledgers_workspace_type").on(t.workspaceId, t.type), index("idx_finance_ledgers_business_unit").on(t.businessUnitId)]);

export const financialAccounts = sqliteTable("financial_accounts", {
  id: text("id").primaryKey(), ledgerId: text("ledger_id").notNull().references(() => financeLedgers.id), name: text("name").notNull(), institution: text("institution"), lastFour: text("last_four"),
  type: text("type", { enum: ["bank", "cash", "credit_card", "loan", "mortgage", "platform", "investment", "asset", "other"] }).notNull(), currency: text("currency").notNull().default("AUD"), openingBalance: real("opening_balance"), currentBalance: real("current_balance"), balanceAsOf: text("balance_as_of"), sourceConnectionId: text("source_connection_id").references(() => sourceConnections.id), active: integer("active", { mode: "boolean" }).notNull().default(true), ...timestamps,
}, t => [index("idx_financial_accounts_ledger_active").on(t.ledgerId, t.active)]);

export const transactionCategories = sqliteTable("transaction_categories", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), ledgerType: text("ledger_type", { enum: ["family", "short_stay", "store", "shared"] }).notNull(), parentId: text("parent_id"), name: text("name").notNull(),
  kind: text("kind", { enum: ["income", "expense", "transfer", "asset", "liability"] }).notNull(), taxTreatment: text("tax_treatment"), active: integer("active", { mode: "boolean" }).notNull().default(true), ...timestamps,
}, t => [uniqueIndex("idx_transaction_categories_workspace_scope_name").on(t.workspaceId, t.ledgerType, t.name)]);

export const financialTransactions = sqliteTable("financial_transactions", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id), ledgerId: text("ledger_id").notNull().references(() => financeLedgers.id), accountId: text("account_id").notNull().references(() => financialAccounts.id), categoryId: text("category_id").references(() => transactionCategories.id),
  occurredAt: text("occurred_at").notNull(), postedAt: text("posted_at"), amount: real("amount").notNull(), currency: text("currency").notNull().default("AUD"), direction: text("direction", { enum: ["inflow", "outflow", "transfer"] }).notNull(), merchant: text("merchant"), description: text("description"), source: text("source", { enum: ["bank_csv", "platform", "accounting_export", "receipt", "manual"] }).notNull(), externalId: text("external_id"), gstAmount: real("gst_amount"), receiptFileId: text("receipt_file_id").references(() => files.id), reconciliationStatus: text("reconciliation_status", { enum: ["unreviewed", "matched", "confirmed", "excluded"] }).notNull().default("unreviewed"), privateNotes: text("private_notes"), ...timestamps,
}, t => [index("idx_financial_transactions_ledger_date").on(t.ledgerId, t.occurredAt), index("idx_financial_transactions_account_review").on(t.accountId, t.reconciliationStatus), uniqueIndex("idx_financial_transactions_account_external").on(t.accountId, t.externalId)]);

export const financeBudgets = sqliteTable("finance_budgets", {
  id: text("id").primaryKey(), ledgerId: text("ledger_id").notNull().references(() => financeLedgers.id), categoryId: text("category_id").notNull().references(() => transactionCategories.id), periodStart: text("period_start").notNull(), periodEnd: text("period_end").notNull(), plannedAmount: real("planned_amount").notNull(), actualAmount: real("actual_amount"), notes: text("notes"), ...timestamps,
}, t => [uniqueIndex("idx_finance_budgets_ledger_category_period").on(t.ledgerId, t.categoryId, t.periodStart)]);

export const netWorthSnapshots = sqliteTable("net_worth_snapshots", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), snapshotDate: text("snapshot_date").notNull(), liquidAssets: real("liquid_assets"), investments: real("investments"), propertyAssets: real("property_assets"), businessAssets: real("business_assets"), totalLiabilities: real("total_liabilities"), netWorth: real("net_worth"), evidenceJson: text("evidence_json").notNull().default("[]"), status: text("status", { enum: ["draft", "confirmed"] }).notNull().default("draft"), ...timestamps,
}, t => [uniqueIndex("idx_net_worth_workspace_date").on(t.workspaceId, t.snapshotDate)]);

export const financeGoals = sqliteTable("finance_goals", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), ledgerId: text("ledger_id").references(() => financeLedgers.id), name: text("name").notNull(), type: text("type", { enum: ["emergency_fund", "debt_reduction", "property", "child", "parents", "health", "retirement", "business", "other"] }).notNull(), targetAmount: real("target_amount"), currentAmount: real("current_amount"), targetDate: text("target_date"), priority: integer("priority").notNull().default(2), status: text("status", { enum: ["draft", "active", "paused", "achieved"] }).notNull().default("draft"), assumptionsJson: text("assumptions_json").notNull().default("{}"), ...timestamps,
}, t => [index("idx_finance_goals_workspace_status_priority").on(t.workspaceId, t.status, t.priority)]);

export const financePeriods = sqliteTable("finance_periods", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), periodStart: text("period_start").notNull(), periodEnd: text("period_end").notNull(), status: text("status", { enum: ["open", "reviewing", "closed"] }).notNull().default("open"), closedAt: text("closed_at"), closedBy: text("closed_by"), summaryJson: text("summary_json").notNull().default("{}"), ...timestamps,
}, t => [uniqueIndex("idx_finance_periods_workspace_start").on(t.workspaceId, t.periodStart)]);

// Knowledge & Writing OS
export const knowledgeNotes = sqliteTable("knowledge_notes", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id), projectId: text("project_id").references(() => projects.id),
  kind: text("kind", { enum: ["reading_note", "quote", "technique", "idea", "person", "scene", "foreshadowing", "timeline_event"] }).notNull(), title: text("title").notNull(), body: text("body"), sourceTitle: text("source_title"), sourceAuthor: text("source_author"), sourceLocator: text("source_locator"), quoteText: text("quote_text"), transformationStatus: text("transformation_status").default("inbox"), privacyLevel: text("privacy_level").notNull().default("private"), fileId: text("file_id").references(() => files.id), ...timestamps,
}, t => [index("idx_knowledge_workspace_kind").on(t.workspaceId, t.kind), index("idx_knowledge_project_kind").on(t.projectId, t.kind)]);

export const topics = sqliteTable("topics", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), name: text("name").notNull(), parentTopicId: text("parent_topic_id"), description: text("description"), ...timestamps,
}, t => [uniqueIndex("idx_topics_workspace_name").on(t.workspaceId, t.name)]);

export const noteTopics = sqliteTable("note_topics", {
  noteId: text("note_id").notNull().references(() => knowledgeNotes.id), topicId: text("topic_id").notNull().references(() => topics.id), relevance: real("relevance").default(1), createdAt: text("created_at").notNull().$defaultFn(() => new Date().toISOString()),
}, t => [uniqueIndex("idx_note_topics_pair").on(t.noteId, t.topicId)]);

// Action Lab replaces the old top-level Network page without deleting Network OS data.
export const actionCards = sqliteTable("action_cards", {
  id: text("id").primaryKey(), ownerEmail: text("owner_email").notNull(), title: text("title").notNull(), source: text("source").notNull().default("自己"),
  why: text("why").notNull().default(""), value: text("value").notNull().default(""), path: text("path").notNull().default(""), cost: text("cost").notNull().default(""),
  test: text("test").notNull().default(""), goCriteria: text("go_criteria").notNull().default(""), stopCriteria: text("stop_criteria").notNull().default(""),
  nextAction: text("next_action").notNull().default(""), feedbackDate: text("feedback_date"), status: text("status").notNull().default("Clarify"), ...timestamps,
}, t => [index("idx_action_cards_owner_status").on(t.ownerEmail,t.status), index("idx_action_cards_feedback").on(t.ownerEmail,t.feedbackDate)]);

export const behaviorExperiments = sqliteTable("behavior_experiments", {
  id: text("id").primaryKey(), ownerEmail: text("owner_email").notNull(), trigger: text("trigger").notNull(), oldPattern: text("old_pattern").notNull().default(""),
  newPattern: text("new_pattern").notNull().default(""), experiment: text("experiment").notNull().default(""), result: text("result").notNull().default(""),
  learning: text("learning").notNull().default(""), systemUpdate: text("system_update").notNull().default(""), status: text("status").notNull().default("Test"), ...timestamps,
}, t => [index("idx_behavior_experiments_owner_status").on(t.ownerEmail,t.status)]);

export const lifeProjectReviews = sqliteTable("life_project_reviews", {
  id: text("id").primaryKey(), ownerEmail: text("owner_email").notNull(), name: text("name").notNull(),
  monthlyValue: text("monthly_value").notNull().default(""), capitalUsed: text("capital_used").notNull().default(""), rubyHours: text("ruby_hours").notNull().default(""), jackHours: text("jack_hours").notNull().default(""),
  stress: integer("stress"), certainty: integer("certainty"), growth: integer("growth"), rubyWillingness: integer("ruby_willingness"),
  biggestIssue: text("biggest_issue").notNull().default(""), decision: text("decision").notNull().default("验证"), ...timestamps,
}, t => [uniqueIndex("idx_life_project_reviews_owner_name").on(t.ownerEmail,t.name)]);

export const householdSnapshots = sqliteTable("household_snapshots", {
  ownerEmail: text("owner_email").primaryKey(), cashOffset: text("cash_offset").notNull().default(""), investments: text("investments").notNull().default(""),
  propertyValueDebt: text("property_value_debt").notNull().default(""), monthlyFixedCost: text("monthly_fixed_cost").notNull().default(""),
  businessCapital: text("business_capital").notNull().default(""), rubyIncome: text("ruby_income").notNull().default(""), jackIncome: text("jack_income").notNull().default(""),
  goals: text("goals").notNull().default(""), updatedAt: text("updated_at").notNull(),
});

export const weeklyReviews = sqliteTable("weekly_reviews", {
  id: text("id").primaryKey(), ownerEmail: text("owner_email").notNull(), weekStart: text("week_start").notNull(),
  completed: text("completed").notNull().default(""), outcomes: text("outcomes").notNull().default(""), delays: text("delays").notNull().default(""),
  newPits: text("new_pits").notNull().default(""), dropCandidates: text("drop_candidates").notNull().default(""), nextThree: text("next_three").notNull().default(""), ...timestamps,
}, t => [uniqueIndex("idx_weekly_reviews_owner_week").on(t.ownerEmail,t.weekStart)]);

// Reading × Writing Academy: the Handbook defines the curriculum; the OS tracks execution.
export const learningPrograms = sqliteTable("learning_programs", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id), projectId: text("project_id").notNull().references(() => projects.id),
  name: text("name").notNull(), durationYearsMin: integer("duration_years_min"), durationYearsMax: integer("duration_years_max"), target: text("target"),
  handbookFileId: text("handbook_file_id").references(() => files.id), handbookVersion: text("handbook_version"), tutorialRoomUrl: text("tutorial_room_url"),
  currentYear: integer("current_year").notNull().default(1), currentPhase: text("current_phase"), currentWeek: integer("current_week"), status: text("status").notNull().default("active"), ...timestamps,
}, t => [uniqueIndex("idx_learning_programs_project").on(t.projectId)]);

export const academyCourses = sqliteTable("academy_courses", {
  id: text("id").primaryKey(), programId: text("program_id").notNull().references(() => learningPrograms.id), code: text("code").notNull(), title: text("title").notNull(),
  yearNumber: integer("year_number"), phase: text("phase"), orderKey: real("order_key"), status: text("status").notNull().default("planned"), progressPercent: real("progress_percent").notNull().default(0), ...timestamps,
}, t => [uniqueIndex("idx_academy_courses_program_code").on(t.programId, t.code), index("idx_academy_courses_program_status").on(t.programId, t.status)]);

export const academyWeeks = sqliteTable("academy_weeks", {
  id: text("id").primaryKey(), courseId: text("course_id").notNull().references(() => academyCourses.id), weekNumber: integer("week_number").notNull(), title: text("title"),
  lectureStatus: text("lecture_status").default("not_started"), tutorialStatus: text("tutorial_status").default("not_started"), revisionStatus: text("revision_status").default("not_started"), status: text("status").notNull().default("planned"), ...timestamps,
}, t => [uniqueIndex("idx_academy_weeks_course_week").on(t.courseId, t.weekNumber)]);

export const academyReadings = sqliteTable("academy_readings", {
  id: text("id").primaryKey(), programId: text("program_id").notNull().references(() => learningPrograms.id), courseId: text("course_id").references(() => academyCourses.id), weekId: text("week_id").references(() => academyWeeks.id),
  title: text("title").notNull(), author: text("author"), locator: text("locator"), status: text("status").notNull().default("planned"), startedAt: text("started_at"), completedAt: text("completed_at"), notes: text("notes"), ...timestamps,
}, t => [index("idx_academy_readings_program_status").on(t.programId, t.status)]);

export const academyAssignments = sqliteTable("academy_assignments", {
  id: text("id").primaryKey(), courseId: text("course_id").notNull().references(() => academyCourses.id), weekId: text("week_id").references(() => academyWeeks.id), title: text("title").notNull(),
  kind: text("kind", { enum: ["close_reading", "tutorial_essay", "creative_writing", "research", "thesis"] }).notNull(), brief: text("brief"), targetWordsMin: integer("target_words_min"), targetWordsMax: integer("target_words_max"), dueAt: text("due_at"), status: text("status").notNull().default("planned"), ...timestamps,
}, t => [index("idx_academy_assignments_course_status").on(t.courseId, t.status)]);

export const academySubmissions = sqliteTable("academy_submissions", {
  id: text("id").primaryKey(), assignmentId: text("assignment_id").notNull().references(() => academyAssignments.id), fileId: text("file_id").references(() => files.id), version: integer("version").notNull().default(1),
  submittedAt: text("submitted_at"), feedback: text("feedback"), grade: text("grade"), revisionNotes: text("revision_notes"), status: text("status").notNull().default("draft"), ...timestamps,
}, t => [uniqueIndex("idx_academy_submissions_assignment_version").on(t.assignmentId, t.version)]);

export const storyProjects = sqliteTable("story_projects", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), projectId: text("project_id").notNull().references(() => projects.id), workingTitle: text("working_title").notNull(), premise: text("premise"), genre: text("genre"), status: text("status").notNull().default("drafting"), targetWords: integer("target_words"), currentWords: integer("current_words").default(0), ...timestamps,
}, t => [uniqueIndex("idx_story_projects_project").on(t.projectId)]);

export const storyEntities = sqliteTable("story_entities", {
  id: text("id").primaryKey(), storyProjectId: text("story_project_id").notNull().references(() => storyProjects.id), kind: text("kind", { enum: ["character", "scene", "timeline_event", "foreshadowing"] }).notNull(), title: text("title").notNull(), contentJson: text("content_json").notNull().default("{}"), orderKey: real("order_key"), status: text("status").notNull().default("active"), plantedInEntityId: text("planted_in_entity_id"), resolvedInEntityId: text("resolved_in_entity_id"), ...timestamps,
}, t => [index("idx_story_entities_project_kind_order").on(t.storyProjectId, t.kind, t.orderKey)]);

// Health OS: each family member has an independent consent and access boundary.
// Owner-only editable health records. Revisions retain measurement and appointment history.
export const familyHealthRecords = sqliteTable("family_health_records", {
  id: text("id").primaryKey(), ownerEmail: text("owner_email").notNull(), member: text("member").notNull(), version: integer("version").notNull().default(0), revisionId: text("revision_id"), updatedAt: text("updated_at").notNull(),
}, t => [uniqueIndex("idx_family_health_owner_member").on(t.ownerEmail,t.member)]);
export const familyHealthRevisions = sqliteTable("family_health_revisions", {
  id: text("id").primaryKey(), recordId: text("record_id").notNull().references(()=>familyHealthRecords.id), version: integer("version").notNull(), displayName: text("display_name").notNull(), birthday: text("birthday"), consent: text("consent").notNull(), medicalHistory: text("medical_history").notNull(), payloadHash: text("payload_hash").notNull(), createdAt: text("created_at").notNull(),
}, t => [uniqueIndex("idx_family_health_record_version").on(t.recordId,t.version)]);
export const familyHealthMeasurements = sqliteTable("family_health_measurements", {
  id: text("id").primaryKey(), revisionId: text("revision_id").notNull().references(()=>familyHealthRevisions.id), itemKey: text("item_key").notNull(), date: text("date").notNull(), heightMm: integer("height_mm"), weightGrams: integer("weight_grams"), position: integer("position").notNull(),
}, t => [uniqueIndex("idx_family_health_measurement_revision").on(t.revisionId,t.itemKey)]);
export const familyHealthAppointments = sqliteTable("family_health_appointments", {
  id: text("id").primaryKey(), revisionId: text("revision_id").notNull().references(()=>familyHealthRevisions.id), itemKey: text("item_key").notNull(), title: text("title").notNull(), startsAt: text("starts_at"), endsAt: text("ends_at"), status: text("status").notNull(), practitioner: text("practitioner").notNull(), location: text("location").notNull(), privateNote: text("private_note").notNull(), position: integer("position").notNull(),
}, t => [uniqueIndex("idx_family_health_appointment_revision").on(t.revisionId,t.itemKey)]);

export const familyMembers = sqliteTable("family_members", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id),
  displayName: text("display_name").notNull(), relationship: text("relationship").notNull(), dateOfBirth: text("date_of_birth"), linkedUserId: text("linked_user_id"), guardianMemberId: text("guardian_member_id"), consentStatus: text("consent_status", { enum: ["owner", "guardian", "granted", "pending", "revoked"] }).notNull().default("pending"), consentGrantedAt: text("consent_granted_at"), archivedAt: text("archived_at"), ...timestamps,
}, t => [index("idx_family_members_workspace_active").on(t.workspaceId, t.archivedAt)]);

export const healthProfiles = sqliteTable("health_profiles", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), moduleId: text("module_id").notNull().references(() => modules.id), familyMemberId: text("family_member_id").notNull().references(() => familyMembers.id),
  heightCm: real("height_cm"), breastfeeding: integer("breastfeeding", { mode: "boolean" }), gestationalDiabetesHistory: integer("gestational_diabetes_history", { mode: "boolean" }).notNull().default(false), postpartumOgttStatus: text("postpartum_ogtt_status", { enum: ["unknown", "not_done", "completed"] }).notNull().default("unknown"), activityNotes: text("activity_notes"), medicationsJson: text("medications_json").notNull().default("[]"), consentJson: text("consent_json").notNull().default("{}"), ...timestamps,
}, t => [uniqueIndex("idx_health_profiles_workspace_member").on(t.workspaceId, t.familyMemberId)]);

export const healthMeasurements = sqliteTable("health_measurements", {
  id: text("id").primaryKey(), profileId: text("profile_id").notNull().references(() => healthProfiles.id), measuredAt: text("measured_at").notNull(), kind: text("kind", { enum: ["weight_kg", "waist_cm", "hba1c", "fasting_glucose", "ogtt_fasting", "ogtt_two_hour", "blood_pressure_systolic", "blood_pressure_diastolic"] }).notNull(), value: real("value").notNull(), unit: text("unit").notNull(), source: text("source", { enum: ["self", "clinician", "laboratory", "device"] }).notNull(), notes: text("notes"), ...timestamps,
}, t => [index("idx_health_measurements_profile_kind_date").on(t.profileId, t.kind, t.measuredAt)]);

export const healthDailyCheckins = sqliteTable("health_daily_checkins", {
  id: text("id").primaryKey(), profileId: text("profile_id").notNull().references(() => healthProfiles.id), localDate: text("local_date").notNull(), energyScore: integer("energy_score"), cravingScore: integer("craving_score"), sleepHours: real("sleep_hours"), sugaryDrinkCount: integer("sugary_drink_count").notNull().default(0), regularMealCount: integer("regular_meal_count").notNull().default(0), afterMealWalkMinutes: integer("after_meal_walk_minutes").notNull().default(0), strengthMinutes: integer("strength_minutes").notNull().default(0), triggerNotes: text("trigger_notes"), ...timestamps,
}, t => [uniqueIndex("idx_health_checkins_profile_date").on(t.profileId, t.localDate)]);

export const healthCareActions = sqliteTable("health_care_actions", {
  id: text("id").primaryKey(), profileId: text("profile_id").notNull().references(() => healthProfiles.id), kind: text("kind", { enum: ["appointment", "screening", "lab", "referral", "follow_up"] }).notNull(), title: text("title").notNull(), provider: text("provider"), dueAt: text("due_at"), completedAt: text("completed_at"), status: text("status", { enum: ["planned", "booked", "completed", "cancelled"] }).notNull().default("planned"), resultSummary: text("result_summary"), fileId: text("file_id").references(() => files.id), ...timestamps,
}, t => [index("idx_health_actions_profile_status_due").on(t.profileId, t.status, t.dueAt)]);

export const healthMedications = sqliteTable("health_medications", {
  id: text("id").primaryKey(), profileId: text("profile_id").notNull().references(() => healthProfiles.id), name: text("name").notNull(), instructions: text("instructions"), prescriber: text("prescriber"), startedAt: text("started_at"), endedAt: text("ended_at"), active: integer("active", { mode: "boolean" }).notNull().default(true), notes: text("notes"), ...timestamps,
}, t => [index("idx_health_medications_profile_active").on(t.profileId, t.active)]);

export const healthImmunisations = sqliteTable("health_immunisations", {
  id: text("id").primaryKey(), profileId: text("profile_id").notNull().references(() => healthProfiles.id), vaccineName: text("vaccine_name").notNull(), doseLabel: text("dose_label"), administeredAt: text("administered_at"), dueAt: text("due_at"), provider: text("provider"), status: text("status", { enum: ["due", "booked", "completed", "declined", "not_applicable"] }).notNull().default("due"), evidenceFileId: text("evidence_file_id").references(() => files.id), notes: text("notes"), ...timestamps,
}, t => [index("idx_health_immunisations_profile_status_due").on(t.profileId, t.status, t.dueAt)]);

export const growthMeasurements = sqliteTable("growth_measurements", {
  id: text("id").primaryKey(), profileId: text("profile_id").notNull().references(() => healthProfiles.id), measuredAt: text("measured_at").notNull(), weightKg: real("weight_kg"), lengthHeightCm: real("length_height_cm"), headCircumferenceCm: real("head_circumference_cm"), percentileJson: text("percentile_json").notNull().default("{}"), source: text("source").notNull().default("clinician"), notes: text("notes"), ...timestamps,
}, t => [index("idx_growth_measurements_profile_date").on(t.profileId, t.measuredAt)]);

// AI Chief of Staff: output is stored, evidenced, and auditable—not trapped in chat.
export const briefings = sqliteTable("briefings", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), type: text("type", { enum: ["daily", "weekly"] }).notNull(), periodStart: text("period_start").notNull(), headline: text("headline").notNull(), summary: text("summary").notNull(), model: text("model"), promptVersion: text("prompt_version"), generatedAt: text("generated_at").notNull(), ...timestamps,
}, t => [uniqueIndex("idx_briefings_workspace_type_period").on(t.workspaceId, t.type, t.periodStart)]);

export const recommendations = sqliteTable("recommendations", {
  id: text("id").primaryKey(), briefingId: text("briefing_id").notNull().references(() => briefings.id), rank: integer("rank").notNull(), type: text("type").notNull(), title: text("title").notNull(), rationale: text("rationale").notNull(), proposedAction: text("proposed_action").notNull(), estimatedImpact: text("estimated_impact"), confidence: real("confidence"), evidenceJson: text("evidence_json").notNull().default("[]"), status: text("status").notNull().default("proposed"), decidedAt: text("decided_at"), ...timestamps,
}, t => [index("idx_recommendations_briefing_rank").on(t.briefingId, t.rank)]);

export const auditLog = sqliteTable("audit_log", {
  id: text("id").primaryKey(), workspaceId: text("workspace_id").notNull().references(() => workspaces.id), actorUserId: text("actor_user_id").notNull(), action: text("action").notNull(), entityType: text("entity_type").notNull(), entityId: text("entity_id").notNull(), moduleId: text("module_id").references(() => modules.id), metadataJson: text("metadata_json").default("{}"), occurredAt: text("occurred_at").notNull(),
}, t => [index("idx_audit_workspace_occurred").on(t.workspaceId, t.occurredAt), index("idx_audit_entity").on(t.entityType, t.entityId)]);

// Stock / ETF trade log. Owner-scoped like the monthly ledger; amounts are
// integer minor units in the trade currency; quantities and per-share prices are
// micro-units so fractional shares and sub-cent prices stay exact. PDFs live in R2; only metadata is stored here.
export const investmentAccounts = sqliteTable("investment_accounts", {
  id: text("id").primaryKey(), ownerEmail: text("owner_email").notNull(), name: text("name").notNull(),
  broker: text("broker").notNull().default(""), currency: text("currency").notNull(),
  createdAt: text("created_at").notNull(), archivedAt: text("archived_at"),
}, t => [uniqueIndex("idx_investment_accounts_owner_name").on(t.ownerEmail, t.name)]);

export const investmentTrades = sqliteTable("investment_trades", {
  id: text("id").primaryKey(), ownerEmail: text("owner_email").notNull(), accountId: text("account_id").notNull().references(() => investmentAccounts.id),
  tradeDate: text("trade_date").notNull(), side: text("side").notNull(), assetType: text("asset_type").notNull(), symbol: text("symbol").notNull(),
  quantityMicro: integer("quantity_micro").notNull(), priceMicro: integer("price_micro").notNull(), amountCents: integer("amount_cents").notNull(), feeCents: integer("fee_cents").notNull(),
  currency: text("currency").notNull(), note: text("note").notNull().default(""), version: integer("version").notNull().default(1),
  payloadHash: text("payload_hash").notNull(), createdAt: text("created_at").notNull(), updatedAt: text("updated_at").notNull(), deletedAt: text("deleted_at"),
}, t => [index("idx_investment_trades_owner_account_date").on(t.ownerEmail, t.accountId, t.tradeDate)]);

export const investmentTradeFiles = sqliteTable("investment_trade_files", {
  id: text("id").primaryKey(), ownerEmail: text("owner_email").notNull(), tradeId: text("trade_id").notNull().references(() => investmentTrades.id),
  objectKey: text("object_key").notNull(), filename: text("filename").notNull(), bytes: integer("bytes").notNull(), sha256: text("sha256").notNull(),
  createdAt: text("created_at").notNull(), deletedAt: text("deleted_at"),
}, t => [uniqueIndex("idx_investment_trade_files_object_key").on(t.objectKey), index("idx_investment_trade_files_trade").on(t.tradeId, t.createdAt)]);
