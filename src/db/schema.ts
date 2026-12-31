import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  integer,
  numeric,
  boolean,
  timestamp,
  date,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

// ==========================================
// Enums
// ==========================================

export const userRoleEnum = pgEnum("user_role", [
  "REQUESTER",
  "DRIVER",
  "FLEET_CONTROLLER",
  "APPROVER",
  "AUDITOR_EXEC",
  "SYSTEM_ADMIN",
]);

export const approverLevelEnum = pgEnum("approver_level", [
  "SUPERVISOR_DEPUTY",
  "DIRECTOR",
]);

export const vehicleTypeEnum = pgEnum("vehicle_type", ["VAN", "PICKUP"]);

export const vehicleStatusEnum = pgEnum("vehicle_status", [
  "ACTIVE",
  "MAINTENANCE",
  "INACTIVE",
]);

export const overnightParkingEnum = pgEnum("overnight_parking", [
  "IN_CAMPUS",
  "OFF_CAMPUS_APPROVED",
]);

export const requestStatusEnum = pgEnum("request_status", [
  "DRAFT",
  "RETURNED_FOR_REVISION",
  "PENDING_CONTROLLER",
  "PENDING_SUPERVISOR",
  "PENDING_DIRECTOR",
  "APPROVED",
  "DRIVER_ACKNOWLEDGED",
  "IN_USE",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
  "VOID",
  "SUPERSEDED",
]);

export const approvalActionEnum = pgEnum("approval_action", [
  "SUBMIT",
  "APPROVE",
  "REJECT",
  "RETURN_FOR_REVISION",
  "OVERRIDE",
  "VOID",
  "CANCEL",
  "SUPERSEDE",
]);

export const documentFormTypeEnum = pgEnum("document_form_type", [
  "ANNEX_1_2",
  "ANNEX_3",
  "ANNEX_4",
  "ANNEX_5",
  "ANNEX_6",
]);

export const documentSnapshotStatusEnum = pgEnum("document_snapshot_status", [
  "ACTIVE",
  "VOID",
]);

export const fuelFundingSourceEnum = pgEnum("fuel_funding_source", [
  "CENTRAL_BUDGET",
  "PROJECT_BUDGET",
]);

// ==========================================
// 1. Users (Google Workspace @smkcc.ac.th + optional DRIVER allowlist)
// ==========================================

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: varchar("email", { length: 255 }).notNull(),
    fullName: varchar("full_name", { length: 255 }).notNull(),
    position: varchar("position", { length: 255 }).notNull().default(""),
    department: varchar("department", { length: 255 }).notNull().default(""),
    role: userRoleEnum("role").notNull().default("REQUESTER"),
    approverLevel: approverLevelEnum("approver_level"),
    lineUserId: varchar("line_user_id", { length: 128 }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("users_email_unique").on(table.email)]
);

// ==========================================
// 2. Vehicles (Strict 2-vehicle scope: 1 VAN + 1 PICKUP)
// ==========================================

export const vehicles = pgTable(
  "vehicles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    vehicleType: vehicleTypeEnum("vehicle_type").notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    plateNumber: varchar("plate_number", { length: 64 }).notNull(),
    brandModel: varchar("brand_model", { length: 255 }).notNull(),
    vin: varchar("vin", { length: 128 }).notNull().default(""),
    engineNumber: varchar("engine_number", { length: 128 }).notNull().default(""),
    seatCapacity: integer("seat_capacity").notNull().default(4),
    status: vehicleStatusEnum("status").notNull().default("ACTIVE"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    // Enforces strictly at most 1 VAN and 1 PICKUP in the college fleet
    uniqueIndex("vehicles_type_strict_unique").on(table.vehicleType),
    uniqueIndex("vehicles_plate_unique").on(table.plateNumber),
  ]
);

// ==========================================
// 3. Vehicle Odometer Baselines (Isolated legacy notes)
// ==========================================

export const vehicleOdometerBaselines = pgTable(
  "vehicle_odometer_baselines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id),
    initialOdometerKm: integer("initial_odometer_km").notNull(),
    baselinePhotoPath: text("baseline_photo_path").notNull(),
    lockedAt: timestamp("locked_at", { withTimezone: true }).defaultNow().notNull(),
    lockedById: uuid("locked_by_id")
      .notNull()
      .references(() => users.id),
    // Strictly isolated from standard mileage aggregations
    disputedLegacyNotes: text("disputed_legacy_notes"),
  },
  (table) => [uniqueIndex("baselines_vehicle_unique").on(table.vehicleId)]
);

// ==========================================
// 4. Route Catalog (Phase 1 distance estimation source)
// ==========================================

export const routeCatalog = pgTable("route_catalog", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  origin: varchar("origin", { length: 255 }).notNull(),
  destination: varchar("destination", { length: 255 }).notNull(),
  standardDistanceKm: numeric("standard_distance_km", { precision: 10, scale: 2 }).notNull(),
  isRoundTrip: boolean("is_round_trip").notNull().default(true),
  notes: text("notes"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// ==========================================
// 5. Vehicle Requests (No hard deletes; status transitions only)
// ==========================================

export const vehicleRequests = pgTable(
  "vehicle_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestNo: varchar("request_no", { length: 64 }).notNull(),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id),
    requesterId: uuid("requester_id")
      .notNull()
      .references(() => users.id),
    assignedDriverId: uuid("assigned_driver_id").references(() => users.id),
    driverName: varchar("driver_name", { length: 255 }).notNull().default(""),
    passengerCount: integer("passenger_count").notNull().default(1),
    passengerNames: jsonb("passenger_names").$type<string[]>().notNull().default([]),
    purpose: text("purpose").notNull(),
    destination: varchar("destination", { length: 500 }).notNull(),
    routeCatalogId: uuid("route_catalog_id").references(() => routeCatalog.id),
    // Distance field #1: Estimated distance (frozen upon final approval)
    estimatedDistanceKm: numeric("estimated_distance_km", { precision: 10, scale: 2 }).notNull(),
    estimatedDistanceFrozenAt: timestamp("estimated_distance_frozen_at", { withTimezone: true }),
    departureAt: timestamp("departure_at", { withTimezone: true }).notNull(),
    returnAt: timestamp("return_at", { withTimezone: true }).notNull(),
    overnightParking: overnightParkingEnum("overnight_parking")
      .notNull()
      .default("IN_CAMPUS"),
    overnightLocation: text("overnight_location"),
    isEmergencyRetroactive: boolean("is_emergency_retroactive").notNull().default(false),
    emergencyReason: text("emergency_reason"),
    emergencyEvidencePath: text("emergency_evidence_path"),
    status: requestStatusEnum("status").notNull().default("PENDING_CONTROLLER"),
    revisionComment: text("revision_comment"),
    overrideReason: text("override_reason"),
    overriddenById: uuid("overridden_by_id").references(() => users.id),
    voidReason: text("void_reason"),
    voidedById: uuid("voided_by_id").references(() => users.id),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    supersededById: uuid("superseded_by_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("vehicle_requests_no_unique").on(table.requestNo),
    index("vehicle_requests_vehicle_time_idx").on(
      table.vehicleId,
      table.departureAt,
      table.returnAt
    ),
    index("vehicle_requests_status_idx").on(table.status),
  ]
);

// ==========================================
// 6. Approval Events (APPEND-ONLY — PG trigger blocks UPDATE/DELETE)
// ==========================================

export const approvalEvents = pgTable(
  "approval_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => vehicleRequests.id),
    step: varchar("step", { length: 64 }).notNull(),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id),
    action: approvalActionEnum("action").notNull(),
    comment: text("comment"),
    reauthMethod: varchar("reauth_method", { length: 64 }),
    reauthVerifiedAt: timestamp("reauth_verified_at", { withTimezone: true }),
    ipAddress: varchar("ip_address", { length: 64 }),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("approval_events_request_idx").on(table.requestId, table.createdAt)]
);

// ==========================================
// 7. Trip Logs (Driver Ack + Check-out + Check-in + Actual Distance & Variance)
// ==========================================

export const tripLogs = pgTable(
  "trip_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => vehicleRequests.id),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id),
    // Secure job-scoped token for driver LINE Group access (no web login required)
    driverAccessToken: varchar("driver_access_token", { length: 64 }),
    driverLineUserId: varchar("driver_line_user_id", { length: 128 }),
    driverDisplayName: varchar("driver_display_name", { length: 255 }),
    // Step 1: Driver Acknowledgment
    acknowledgedById: uuid("acknowledged_by_id").references(() => users.id),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    // Step 2: Departure Check-out
    departureOdometerKm: integer("departure_odometer_km"),
    departurePhotoPath: text("departure_photo_path"),
    departureFuelLevel: varchar("departure_fuel_level", { length: 32 }),
    departureNotes: text("departure_notes"),
    checkedOutById: uuid("checked_out_by_id").references(() => users.id),
    checkedOutAt: timestamp("checked_out_at", { withTimezone: true }),
    // Step 3: Return Check-in
    returnOdometerKm: integer("return_odometer_km"),
    returnPhotoPath: text("return_photo_path"),
    returnFuelLevel: varchar("return_fuel_level", { length: 32 }),
    damageNotes: text("damage_notes"),
    checkedInById: uuid("checked_in_by_id").references(() => users.id),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
    // Fleet Controller verification
    verifiedById: uuid("verified_by_id").references(() => users.id),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    // Distance field #2 & #3: Actual distance & variance
    actualDistanceKm: integer("actual_distance_km"),
    variancePct: numeric("variance_pct", { precision: 8, scale: 2 }),
    varianceFlag: boolean("variance_flag").notNull().default(false),
    varianceReason: text("variance_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("trip_logs_request_unique").on(table.requestId)]
);

// ==========================================
// 8. Fuel & Expense Records (AUDIT/COMPARISON ONLY — NO DISBURSEMENT AUTHORITY)
// ==========================================

export const fuelExpenseRecords = pgTable(
  "fuel_expense_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id").references(() => vehicleRequests.id),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id),
    taxInvoiceNo: varchar("tax_invoice_no", { length: 128 }).notNull(),
    fundingSource: fuelFundingSourceEnum("funding_source")
      .notNull()
      .default("CENTRAL_BUDGET"),
    projectName: varchar("project_name", { length: 255 }),
    plateMatched: boolean("plate_matched").notNull().default(true),
    odometerAtFillKm: integer("odometer_at_fill_km").notNull(),
    liters: numeric("liters", { precision: 10, scale: 2 }).notNull(),
    totalBaht: numeric("total_baht", { precision: 12, scale: 2 }).notNull(),
    bahtPerKm: numeric("baht_per_km", { precision: 10, scale: 2 }),
    receiptPhotoPath: text("receipt_photo_path"),
    notes: text("notes"),
    auditOnlyConfirmed: boolean("audit_only_confirmed").notNull().default(true),
    recordedById: uuid("recorded_by_id").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("fuel_records_vehicle_idx").on(table.vehicleId, table.createdAt)]
);

// ==========================================
// 9. Document Snapshots (Immutable PDF + SHA-256 + QR Verification)
// ==========================================

export const documentSnapshots = pgTable(
  "document_snapshots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => vehicleRequests.id),
    formType: documentFormTypeEnum("form_type").notNull(),
    version: integer("version").notNull().default(1),
    status: documentSnapshotStatusEnum("status").notNull().default("ACTIVE"),
    pdfStoragePath: text("pdf_storage_path").notNull(),
    sha256Hash: varchar("sha256_hash", { length: 64 }).notNull(),
    verificationCode: varchar("verification_code", { length: 64 }).notNull(),
    generatedAt: timestamp("generated_at", { withTimezone: true }).defaultNow().notNull(),
    generatedById: uuid("generated_by_id")
      .notNull()
      .references(() => users.id),
  },
  (table) => [
    uniqueIndex("document_snapshots_verify_unique").on(table.verificationCode),
    index("document_snapshots_request_idx").on(table.requestId, table.formType),
  ]
);

// ==========================================
// 10. Audit Logs (APPEND-ONLY — PG trigger blocks UPDATE/DELETE)
// ==========================================

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorId: uuid("actor_id").references(() => users.id),
    entityType: varchar("entity_type", { length: 64 }).notNull(),
    entityId: varchar("entity_id", { length: 128 }).notNull(),
    action: varchar("action", { length: 64 }).notNull(),
    beforeJson: jsonb("before_json"),
    afterJson: jsonb("after_json"),
    reason: text("reason"),
    ipAddress: varchar("ip_address", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("audit_logs_entity_idx").on(table.entityType, table.entityId),
    index("audit_logs_created_idx").on(table.createdAt),
  ]
);

// ==========================================
// 11. Delegations (ผู้รักษาราชการแทน)
// ==========================================

export const delegations = pgTable(
  "delegations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    delegatorId: uuid("delegator_id")
      .notNull()
      .references(() => users.id),
    delegateeId: uuid("delegatee_id")
      .notNull()
      .references(() => users.id),
    approverLevel: approverLevelEnum("approver_level").notNull(),
    orderReferenceNo: varchar("order_reference_no", { length: 128 }).notNull(),
    effectiveFrom: timestamp("effective_from", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdById: uuid("created_by_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("delegations_delegatee_idx").on(table.delegateeId, table.isActive, table.expiresAt),
  ]
);

// ==========================================
// 12. Vehicle Asset Registers (แบบ 1 / แบบ 2)
// ==========================================

export const vehicleAssetRegisters = pgTable(
  "vehicle_asset_registers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id),
    acquisitionDate: date("acquisition_date"),
    acquisitionCostBaht: numeric("acquisition_cost_baht", { precision: 14, scale: 2 }),
    budgetSource: varchar("budget_source", { length: 255 }).notNull().default(""),
    insuranceExpiry: date("insurance_expiry"),
    actExpiry: date("act_expiry"),
    inspectionExpiry: date("inspection_expiry"),
    annualFuelBenchmarkKmPerLiter: numeric("annual_fuel_benchmark_km_per_liter", {
      precision: 6,
      scale: 2,
    }),
    transferDisposalNotes: text("transfer_disposal_notes"),
    updatedById: uuid("updated_by_id").references(() => users.id),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("asset_registers_vehicle_unique").on(table.vehicleId)]
);

// ==========================================
// 13. Accident / Damage Reports (แบบ 5)
// ==========================================

export const accidentReports = pgTable(
  "accident_reports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reportNo: varchar("report_no", { length: 64 }).notNull(),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id),
    requestId: uuid("request_id").references(() => vehicleRequests.id),
    incidentAt: timestamp("incident_at", { withTimezone: true }).notNull(),
    location: varchar("location", { length: 500 }).notNull(),
    driverName: varchar("driver_name", { length: 255 }).notNull(),
    severity: varchar("severity", { length: 32 }).notNull().default("MINOR"),
    description: text("description").notNull(),
    damageSummary: text("damage_summary").notNull(),
    policeReportNo: varchar("police_report_no", { length: 128 }),
    insuranceClaimNo: varchar("insurance_claim_no", { length: 128 }),
    photoPath: text("photo_path"),
    reportedById: uuid("reported_by_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("accident_reports_no_unique").on(table.reportNo),
    index("accident_reports_vehicle_idx").on(table.vehicleId, table.incidentAt),
  ]
);

// ==========================================
// 14. Maintenance Logbook (แบบ 6 — แยกจากค่าน้ำมัน/เบิกจ่าย)
// ==========================================

export const maintenanceLogs = pgTable(
  "maintenance_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id),
    serviceDate: date("service_date").notNull(),
    odometerKm: integer("odometer_km").notNull(),
    serviceType: varchar("service_type", { length: 128 }).notNull(),
    partsReplaced: text("parts_replaced").notNull(),
    vendorName: varchar("vendor_name", { length: 255 }).notNull().default(""),
    costBaht: numeric("cost_baht", { precision: 12, scale: 2 }).notNull(),
    inspectorSignOffName: varchar("inspector_sign_off_name", { length: 255 }).notNull(),
    nextServiceOdometerKm: integer("next_service_odometer_km"),
    receiptPhotoPath: text("receipt_photo_path"),
    notes: text("notes"),
    recordedById: uuid("recorded_by_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("maintenance_logs_vehicle_idx").on(table.vehicleId, table.serviceDate)]
);

// Type exports
export type User = typeof users.$inferSelect;
export type Vehicle = typeof vehicles.$inferSelect;
export type VehicleOdometerBaseline = typeof vehicleOdometerBaselines.$inferSelect;
export type RouteCatalogItem = typeof routeCatalog.$inferSelect;
export type VehicleRequest = typeof vehicleRequests.$inferSelect;
export type ApprovalEvent = typeof approvalEvents.$inferSelect;
export type TripLog = typeof tripLogs.$inferSelect;
export type FuelExpenseRecord = typeof fuelExpenseRecords.$inferSelect;
export type DocumentSnapshot = typeof documentSnapshots.$inferSelect;
export type AuditLog = typeof auditLogs.$inferSelect;
export type Delegation = typeof delegations.$inferSelect;
export type VehicleAssetRegister = typeof vehicleAssetRegisters.$inferSelect;
export type AccidentReport = typeof accidentReports.$inferSelect;
export type MaintenanceLog = typeof maintenanceLogs.$inferSelect;
