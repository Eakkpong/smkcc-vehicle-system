import { describe, it, expect } from "vitest";
import {
  evaluateEmailEligibility,
  validateBookingTiming,
  hasTimeOverlap,
  calculateTripMetrics,
  getNextApprovalTransition,
  calculateFuelBahtPerKm,
  isDelegationActive,
  evaluateExpiryStatus,
} from "@/lib/domain-rules";

describe("SMKCC Domain Rules — Non-Negotiable Governance Controls", () => {
  describe("Google Workspace Domain & Driver Allowlist Policy", () => {
    it("allows college @smkcc.ac.th emails without driver-only restriction", () => {
      // Arrange
      const email = "director@smkcc.ac.th";

      // Act
      const result = evaluateEmailEligibility(email, "smkcc.ac.th", []);

      // Assert
      expect(result.allowed).toBe(true);
      expect(result.isCollegeDomain).toBe(true);
      expect(result.forcedDriverOnly).toBe(false);
    });

    it("rejects external Gmail addresses that are not allowlisted", () => {
      // Arrange
      const email = "outsider@gmail.com";

      // Act
      const result = evaluateEmailEligibility(email, "smkcc.ac.th", []);

      // Assert
      expect(result.allowed).toBe(false);
      expect(result.isCollegeDomain).toBe(false);
    });

    it("allows explicitly allowlisted external Gmail ONLY as forcedDriverOnly", () => {
      // Arrange
      const email = "driver.personal@gmail.com";

      // Act
      const result = evaluateEmailEligibility(email, "smkcc.ac.th", [
        "driver.personal@gmail.com",
      ]);

      // Assert
      expect(result.allowed).toBe(true);
      expect(result.isCollegeDomain).toBe(false);
      expect(result.forcedDriverOnly).toBe(true);
    });
  });

  describe("Backdated Booking Blocker & EMERGENCY_RETROACTIVE", () => {
    const now = new Date("2026-12-28T10:00:00+07:00");

    it("blocks backdated standard permits", () => {
      // Arrange
      const departureAt = new Date("2026-12-27T08:00:00+07:00");
      const returnAt = new Date("2026-12-27T17:00:00+07:00");

      // Act
      const result = validateBookingTiming({
        departureAt,
        returnAt,
        now,
        isEmergencyRetroactive: false,
      });

      // Assert
      expect(result.valid).toBe(false);
      expect(result.error).toContain("EMERGENCY_RETROACTIVE");
    });

    it("blocks EMERGENCY_RETROACTIVE if evidence or reason is missing", () => {
      // Arrange
      const departureAt = new Date("2026-12-27T08:00:00+07:00");
      const returnAt = new Date("2026-12-27T17:00:00+07:00");

      // Act
      const result = validateBookingTiming({
        departureAt,
        returnAt,
        now,
        isEmergencyRetroactive: true,
        emergencyReason: "เหตุฉุกเฉินด่วนมากต้องส่งนักศึกษาไปโรงพยาบาล",
        emergencyEvidencePath: null,
      });

      // Assert
      expect(result.valid).toBe(false);
      expect(result.error).toContain("หลักฐาน");
    });

    it("allows EMERGENCY_RETROACTIVE when both reason and evidence are supplied", () => {
      // Arrange
      const departureAt = new Date("2026-12-27T08:00:00+07:00");
      const returnAt = new Date("2026-12-27T17:00:00+07:00");

      // Act
      const result = validateBookingTiming({
        departureAt,
        returnAt,
        now,
        isEmergencyRetroactive: true,
        emergencyReason: "เหตุฉุกเฉินด่วนมากต้องส่งนักศึกษาไปโรงพยาบาล",
        emergencyEvidencePath: "photos/emergency/proof.jpg",
      });

      // Assert
      expect(result.valid).toBe(true);
    });
  });

  describe("2-Vehicle Conflict Detection", () => {
    it("detects overlapping intervals and allows adjacent non-overlapping intervals", () => {
      // Arrange
      const aStart = new Date("2026-12-29T08:00:00+07:00");
      const aEnd = new Date("2026-12-29T12:00:00+07:00");
      const overlapStart = new Date("2026-12-29T11:30:00+07:00");
      const overlapEnd = new Date("2026-12-29T15:00:00+07:00");
      const adjacentStart = new Date("2026-12-29T12:00:00+07:00");
      const adjacentEnd = new Date("2026-12-29T16:00:00+07:00");

      // Act & Assert
      expect(hasTimeOverlap(aStart, aEnd, overlapStart, overlapEnd)).toBe(true);
      expect(hasTimeOverlap(aStart, aEnd, adjacentStart, adjacentEnd)).toBe(false);
    });
  });

  describe("4-Stage Approval Progression & RBAC", () => {
    it("enforces exact progression: Controller -> Supervisor/Deputy -> Director -> APPROVED", () => {
      // Act
      const step1 = getNextApprovalTransition("PENDING_CONTROLLER", "FLEET_CONTROLLER", null);
      const step2 = getNextApprovalTransition("PENDING_SUPERVISOR", "APPROVER", "SUPERVISOR_DEPUTY");
      const step3 = getNextApprovalTransition("PENDING_DIRECTOR", "APPROVER", "DIRECTOR");

      // Assert
      expect(step1).toMatchObject({ allowed: true, nextStatus: "PENDING_SUPERVISOR" });
      expect(step2).toMatchObject({ allowed: true, nextStatus: "PENDING_DIRECTOR" });
      expect(step3).toMatchObject({ allowed: true, nextStatus: "APPROVED" });
    });

    it("blocks wrong roles or skipped approval stages", () => {
      // Act
      const wrongRole = getNextApprovalTransition("PENDING_DIRECTOR", "FLEET_CONTROLLER", null);
      const deputyTryingDirector = getNextApprovalTransition(
        "PENDING_DIRECTOR",
        "APPROVER",
        "SUPERVISOR_DEPUTY"
      );

      // Assert
      expect(wrongRole.allowed).toBe(false);
      expect(deputyTryingDirector.allowed).toBe(false);
    });

    it("allows active delegation (ผู้รักษาราชการแทน) to approve Director stage and rejects expired delegation", () => {
      // Arrange
      const now = new Date("2026-12-29T10:00:00+07:00");
      const activeOrder = {
        isActive: true,
        effectiveFrom: new Date("2026-12-28T00:00:00+07:00"),
        expiresAt: new Date("2026-12-31T23:59:59+07:00"),
      };
      const expiredOrder = {
        isActive: true,
        effectiveFrom: new Date("2026-12-01T00:00:00+07:00"),
        expiresAt: new Date("2026-12-20T23:59:59+07:00"),
      };

      // Act
      const isActiveOk = isDelegationActive(activeOrder, now);
      const isExpiredOk = isDelegationActive(expiredOrder, now);
      const actingDirectorApproval = getNextApprovalTransition(
        "PENDING_DIRECTOR",
        "APPROVER",
        "SUPERVISOR_DEPUTY",
        "DIRECTOR"
      );

      // Assert
      expect(isActiveOk).toBe(true);
      expect(isExpiredOk).toBe(false);
      expect(actingDirectorApproval).toMatchObject({ allowed: true, nextStatus: "APPROVED" });
    });
  });

  describe("Odometer, Actual Distance & Variance Calculation", () => {
    it("computes actualDistanceKm separately from estimatedDistanceKm and flags >20% variance", () => {
      // Arrange & Act
      const res = calculateTripMetrics({
        departureOdometerKm: 50000,
        returnOdometerKm: 50140,
        estimatedDistanceKm: 100,
        baselineOdometerKm: 49500,
        previousTripReturnOdometerKm: 49998,
      });

      // Assert
      expect(res.valid).toBe(true);
      expect(res.actualDistanceKm).toBe(140);
      expect(res.variancePct).toBe(40);
      expect(res.varianceFlag).toBe(true);
    });

    it("rejects departure odometer below locked baseline", () => {
      // Arrange & Act
      const res = calculateTripMetrics({
        departureOdometerKm: 49000,
        returnOdometerKm: 49100,
        estimatedDistanceKm: 100,
        baselineOdometerKm: 50000,
      });

      // Assert
      expect(res.valid).toBe(false);
      expect(res.error).toContain("Baseline");
    });

    it("calculates fuel comparison baht/km accurately", () => {
      expect(calculateFuelBahtPerKm(1200, 300)).toBe(4);
      expect(calculateFuelBahtPerKm(1200, 0)).toBeNull();
    });

    it("detects expired, expiring-soon (<=30d), and valid vehicle document dates", () => {
      // Arrange
      const now = new Date("2026-12-29T10:00:00+07:00");

      // Act & Assert
      expect(evaluateExpiryStatus("2026-12-20", now).status).toBe("EXPIRED");
      expect(evaluateExpiryStatus("2027-01-15", now).status).toBe("EXPIRING_SOON");
      expect(evaluateExpiryStatus("2027-06-01", now).status).toBe("OK");
      expect(evaluateExpiryStatus(null, now).status).toBe("NONE");
    });
  });
});
