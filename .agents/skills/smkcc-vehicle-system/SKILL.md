---
name: smkcc-vehicle-system
description: >
  Blueprint and implementation skill for building the Official Vehicle Request,
  Approval, and Fleet Control System for Samut Sakhon Community College (SMKCC)
  using Next.js, PostgreSQL, Google Workspace (Gmail) OAuth, LINE OA alerts,
  and Docker/Coolify deployment.
---

# SMKCC Official Vehicle Approval & Fleet Control System Skill

Use this skill when generating architecture, database migrations, APIs, PDF/form
exporters, RBAC guards, and deployment configs for the **SMKCC Vehicle System**.

## 1. Core Scope & Non-Negotiable Rules

- **Fleet Scope (Strict):** Manage **only 2 college-owned vehicles**:
  - 1 Van (รถตู้)
  - 1 Pickup Truck (รถกระบะ)
- **Auditability & Immutability:**
  - Append-only `audit_logs` and `approval_events`; prohibit hard deletes on requests, trip logs, and approvals.
  - Use explicit status transitions (`VOID` / `โมฆะ`, `CANCELLED`, `SUPERSEDED`) with mandatory reason and actor metadata.
  - Freeze immutable document snapshots (`PDF` + `SHA-256` + verification/QR reference) upon final approval.
- **Approval Workflow & Timing:**
  - Flow: `Requester (ผู้ขอใช้รถ)` → `Fleet Controller (ผู้ควบคุมยานพาหนะ)` → `Supervisor/Deputy (หัวหน้างาน/รอง ผอ.)` → `Director (ผู้อำนวยการ)` **before departure**.
  - Block backdated standard permits. Emergency/post-trip entries must carry an explicit `EMERGENCY_RETROACTIVE` tag and supporting evidence.
  - Support delegation (`ผู้รักษาราชการแทน`) with order reference and expiry date.
- **Financial Separation:**
  - Record fuel/expenses (tax invoice reference, vehicle plate match, odometer context, `บาท/กม.`) for audit/comparison **only**.
  - **Do not** build automated payment approval or disbursement authority into this system.

## 2. Authentication & RBAC (Gmail / Google Workspace)

- Authenticate via **Google OAuth / Gmail** restricted to the college domain (e.g., `@smkcc.ac.th`).
- Map emails to 4 RBAC roles:
  1. `REQUESTER` (ผู้ขอใช้รถ) — own requests & own Annex Form 3 PDF.
  2. `FLEET_CONTROLLER` (ผู้ควบคุมยานพาหนะ) — dispatch, odometer verification, conflict `OVERRIDE` (with reason), `VOID`, exports.
  3. `APPROVER` (ผู้อนุมัติ) — approve/reject with step-up re-authentication/MFA, overview dashboards.
  4. `AUDITOR_EXEC` (ผู้ตรวจสอบ/ผู้บริหาร) — read-only access to logs, snapshots, Annex Forms 1–6, PDF/Excel/CSV exports.
- Require step-up re-authentication (re-auth/OTP/MFA) at approval time; never treat a raw LINE OA button click as final legal approval.

## 3. Odometer, Distance & Conflict Controls

- **Baseline Table (`vehicle_odometer_baselines`):** Lock initial real odometer reading + photo at go-live. Keep disputed/legacy external references in separate notes so they never pollute normal mileage totals.
- **Key & Logbook Check-in/Check-out:** Require departure and return odometer readings, photos, fuel level, damage notes, and overnight parking location (`IN_CAMPUS` vs `OFF_CAMPUS_APPROVED`).
- **Distance Tracking (3 distinct fields):**
  - `estimated_distance_km` (Route Catalog first in Phase 1; optional Routing API/OSRM in Phase 2, frozen at approval).
  - `actual_distance_km` (`return_odometer - departure_odometer`).
  - `variance_pct` / flags against previous trip and baseline.
- **Conflict Prevention:** Auto-block overlapping bookings for the 2 vehicles on the calendar with distinct status colors (`PENDING`, `APPROVED`, `IN_USE`, `EMERGENCY_RETROACTIVE`, `VOID`), except explicit controller `OVERRIDE`.

## 4. Official Annex Forms (แบบฟอร์มแนบท้ายระเบียบ)

Generate PDF/print views from a **Single Source of Truth** with `DRAFT` watermark before final approval and `QR Code` + `SHA-256` + `VOID` watermark after cancellation:

- **แบบ 1 / แบบ 2:** Vehicle asset register (acquisition, transfer/disposal, VIN/engine, insurance/Act/inspection expiry, annual fuel benchmark).
- **แบบ 3:** Vehicle request & authorization permit (snapshot at approval).
- **แบบ 4:** Trip logbook (departure/return odometer, distance, driver, remarks).
- **แบบ 5:** Accident / damage report (dedicated immediate incident flow during or after trip).
- **แบบ 6:** Maintenance logbook (periodic service, parts, inspection sign-off, separate from fuel/disbursement).

## 5. Stack, Notifications & Deployment

- **App Stack:** Next.js (App Router, TypeScript), PostgreSQL (isolated schema/DB), object/volume storage for compressed odometer & incident photos.
- **Notifications:** LINE OA webhooks/alerts for status updates and deep links back to authenticated web views.
- **Deployment:** Containerized for internal server (`smkcc-server`) via **Docker / Coolify** with health checks, backups, and environment variable templates.

## 6. Phased Delivery Guidance for Antigravity

- **Phase 1 (MVP):** Google Workspace domain auth + RBAC, 2-vehicle master + baselines, booking + conflict blocker + override, check-in/out photos, Route Catalog estimates, append-only audit/approval logs, Annex Forms 3 & 4 PDF + SHA-256/QR, LINE OA alerts, Coolify `docker-compose`.
- **Phase 2:** Annex Forms 1/2, 5, 6; delegation workflows; hybrid signed-PDF upload / PKI readiness; OSRM/Routes API caching; Excel/CSV audit packs.

## 7. Implementation Checklist Before Finishing Any Task

- [ ] Confirm no hard-delete endpoints exist on core operational records.
- [ ] Confirm domain restriction (`@smkcc.ac.th`) and role/re-auth checks on mutations.
- [ ] Confirm `estimated_distance_km` and `actual_distance_km` stay separate.
- [ ] Confirm fuel/expense UI explicitly states it does not approve disbursements.
- [ ] Confirm disputed/legacy notes are isolated from standard mileage aggregations.
