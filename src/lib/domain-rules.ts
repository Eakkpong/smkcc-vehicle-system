export type UserRole =
  | "REQUESTER"
  | "DRIVER"
  | "FLEET_CONTROLLER"
  | "APPROVER"
  | "AUDITOR_EXEC"
  | "SYSTEM_ADMIN";

export type ApproverLevel = "SUPERVISOR_DEPUTY" | "DIRECTOR" | null;

export type RequestStatus =
  | "DRAFT"
  | "RETURNED_FOR_REVISION"
  | "PENDING_CONTROLLER"
  | "PENDING_SUPERVISOR"
  | "PENDING_DIRECTOR"
  | "APPROVED"
  | "DRIVER_ACKNOWLEDGED"
  | "IN_USE"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED"
  | "VOID"
  | "SUPERSEDED";

export const ACTIVE_BOOKING_STATUSES: readonly RequestStatus[] = [
  "PENDING_CONTROLLER",
  "PENDING_SUPERVISOR",
  "PENDING_DIRECTOR",
  "APPROVED",
  "DRIVER_ACKNOWLEDGED",
  "IN_USE",
] as const;

export const STATUS_META: Record<
  RequestStatus,
  { labelTh: string; badgeClass: string; calendarClass: string }
> = {
  DRAFT: {
    labelTh: "ร่างคำขอ",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-300",
    calendarClass: "bg-slate-200 text-slate-800 border-l-4 border-slate-500",
  },
  RETURNED_FOR_REVISION: {
    labelTh: "ตีกลับให้ผู้ขอแก้ไข",
    badgeClass: "bg-orange-100 text-orange-900 border-orange-400",
    calendarClass: "bg-orange-100 text-orange-950 border-l-4 border-orange-600",
  },
  PENDING_CONTROLLER: {
    labelTh: "รอผู้ควบคุมรถตรวจสอบ",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-300",
    calendarClass: "bg-amber-100 text-amber-900 border-l-4 border-amber-500",
  },
  PENDING_SUPERVISOR: {
    labelTh: "รอหัวหน้างาน/รอง ผอ.",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-300",
    calendarClass: "bg-amber-100 text-amber-900 border-l-4 border-amber-500",
  },
  PENDING_DIRECTOR: {
    labelTh: "รอผู้อำนวยการอนุมัติ",
    badgeClass: "bg-orange-100 text-orange-800 border-orange-300",
    calendarClass: "bg-orange-100 text-orange-900 border-l-4 border-orange-500",
  },
  APPROVED: {
    labelTh: "อนุมัติแล้ว (รอ พขร. รับทราบ)",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300",
    calendarClass: "bg-emerald-100 text-emerald-900 border-l-4 border-emerald-600",
  },
  DRIVER_ACKNOWLEDGED: {
    labelTh: "พขร. รับทราบใบงานแล้ว",
    badgeClass: "bg-teal-100 text-teal-800 border-teal-300",
    calendarClass: "bg-teal-100 text-teal-900 border-l-4 border-teal-600",
  },
  IN_USE: {
    labelTh: "กำลังใช้งานรถ",
    badgeClass: "bg-blue-100 text-blue-800 border-blue-300",
    calendarClass: "bg-blue-100 text-blue-900 border-l-4 border-blue-600",
  },
  COMPLETED: {
    labelTh: "เดินทางเสร็จสิ้น",
    badgeClass: "bg-indigo-100 text-indigo-800 border-indigo-300",
    calendarClass: "bg-indigo-100 text-indigo-900 border-l-4 border-indigo-600",
  },
  REJECTED: {
    labelTh: "ไม่อนุมัติ",
    badgeClass: "bg-rose-100 text-rose-800 border-rose-300",
    calendarClass: "bg-rose-100 text-rose-900 border-l-4 border-rose-600",
  },
  CANCELLED: {
    labelTh: "ยกเลิกคำขอ",
    badgeClass: "bg-zinc-100 text-zinc-700 border-zinc-300",
    calendarClass: "bg-zinc-200 text-zinc-700 border-l-4 border-zinc-500 line-through",
  },
  VOID: {
    labelTh: "โมฆะ (VOID)",
    badgeClass: "bg-red-100 text-red-900 border-red-400",
    calendarClass: "bg-red-100 text-red-900 border-l-4 border-red-700 line-through",
  },
  SUPERSEDED: {
    labelTh: "ถูกแทนที่ด้วยฉบับใหม่",
    badgeClass: "bg-purple-100 text-purple-800 border-purple-300",
    calendarClass: "bg-purple-100 text-purple-900 border-l-4 border-purple-500 line-through",
  },
};

export interface EmailEligibilityResult {
  allowed: boolean;
  isCollegeDomain: boolean;
  forcedDriverOnly: boolean;
  reason?: string;
}

/**
 * Enforces Google Workspace domain restriction (@smkcc.ac.th).
 * Non-college Gmail addresses are ONLY allowed if explicitly listed in DRIVER_ALLOWED_EMAILS,
 * and can NEVER be elevated to FLEET_CONTROLLER, APPROVER, or AUDITOR_EXEC.
 */
export function evaluateEmailEligibility(
  email: string,
  allowedDomain = "smkcc.ac.th",
  driverAllowedEmails: string[] = []
): EmailEligibilityResult {
  const normalized = email.trim().toLowerCase();
  const domain = allowedDomain.trim().toLowerCase();
  const parts = normalized.split("@");

  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return {
      allowed: false,
      isCollegeDomain: false,
      forcedDriverOnly: false,
      reason: "รูปแบบอีเมลไม่ถูกต้อง",
    };
  }

  if (parts[1] === domain) {
    return {
      allowed: true,
      isCollegeDomain: true,
      forcedDriverOnly: false,
    };
  }

  const normalizedAllowlist = driverAllowedEmails.map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (normalizedAllowlist.includes(normalized)) {
    return {
      allowed: true,
      isCollegeDomain: false,
      forcedDriverOnly: true,
    };
  }

  return {
    allowed: false,
    isCollegeDomain: false,
    forcedDriverOnly: false,
    reason: `อนุญาตเฉพาะอีเมลองค์กร @${domain} เท่านั้น`,
  };
}

/**
 * Blocks backdated standard vehicle permits.
 * Emergency retroactive requests require explicit flag, reason, and supporting evidence.
 */
export function validateBookingTiming(input: {
  departureAt: Date;
  returnAt: Date;
  now?: Date;
  isEmergencyRetroactive: boolean;
  emergencyReason?: string | null;
  emergencyEvidencePath?: string | null;
}): { valid: boolean; error?: string } {
  const now = input.now ?? new Date();

  if (input.returnAt.getTime() <= input.departureAt.getTime()) {
    return {
      valid: false,
      error: "วันและเวลากลับต้องมากกว่าวันและเวลาออกเดินทาง",
    };
  }

  const isBackdated = input.departureAt.getTime() < now.getTime();
  if (isBackdated && !input.isEmergencyRetroactive) {
    return {
      valid: false,
      error:
        "ไม่อนุญาตให้ขอใช้รถย้อนหลังแบบปกติ หากเป็นกรณีฉุกเฉินต้องระบุ EMERGENCY_RETROACTIVE พร้อมเหตุผลและหลักฐานประกอบ",
    };
  }

  if (input.isEmergencyRetroactive) {
    if (!input.emergencyReason || input.emergencyReason.trim().length < 10) {
      return {
        valid: false,
        error: "กรณีฉุกเฉินย้อนหลังต้องระบุเหตุผลความจำเป็นอย่างน้อย 10 ตัวอักษร",
      };
    }
    if (!input.emergencyEvidencePath || input.emergencyEvidencePath.trim().length === 0) {
      return {
        valid: false,
        error: "กรณีฉุกเฉินย้อนหลังต้องแนบหลักฐานประกอบทุกครั้ง",
      };
    }
  }

  return { valid: true };
}

/**
 * Checks whether two time intervals overlap (strictly: [startA, endA) intersects [startB, endB)).
 */
export function hasTimeOverlap(
  startA: Date,
  endA: Date,
  startB: Date,
  endB: Date
): boolean {
  return startA.getTime() < endB.getTime() && endA.getTime() > startB.getTime();
}

/**
 * Computes actual distance and variance against frozen estimated distance and baseline/previous odometer.
 * Keeps estimated_distance_km and actual_distance_km strictly separate.
 */
export function calculateTripMetrics(input: {
  departureOdometerKm: number;
  returnOdometerKm: number;
  estimatedDistanceKm: number;
  baselineOdometerKm?: number | null;
  previousTripReturnOdometerKm?: number | null;
  varianceThresholdPct?: number;
}): {
  valid: boolean;
  error?: string;
  actualDistanceKm?: number;
  variancePct?: number;
  varianceFlag?: boolean;
  warnings: string[];
} {
  const warnings: string[] = [];
  const threshold = input.varianceThresholdPct ?? 20;

  if (input.departureOdometerKm < 0 || input.returnOdometerKm < 0) {
    return { valid: false, error: "เลขไมล์ต้องไม่ติดลบ", warnings };
  }

  if (input.returnOdometerKm < input.departureOdometerKm) {
    return {
      valid: false,
      error: "เลขไมล์ขากลับต้องไม่น้อยกว่าเลขไมล์ขาออก",
      warnings,
    };
  }

  if (
    typeof input.baselineOdometerKm === "number" &&
    input.departureOdometerKm < input.baselineOdometerKm
  ) {
    return {
      valid: false,
      error: `เลขไมล์ขาออก (${input.departureOdometerKm}) น้อยกว่าเลขไมล์ตั้งต้น Baseline (${input.baselineOdometerKm})`,
      warnings,
    };
  }

  if (
    typeof input.previousTripReturnOdometerKm === "number" &&
    input.departureOdometerKm < input.previousTripReturnOdometerKm
  ) {
    warnings.push(
      `เลขไมล์ขาออก (${input.departureOdometerKm}) น้อยกว่าเลขไมล์จบทริปก่อนหน้า (${input.previousTripReturnOdometerKm})`
    );
  }

  if (
    typeof input.previousTripReturnOdometerKm === "number" &&
    input.departureOdometerKm - input.previousTripReturnOdometerKm > 15
  ) {
    warnings.push(
      `มีระยะทางที่ไม่ได้บันทึกก่อนออกเดินทาง ${input.departureOdometerKm - input.previousTripReturnOdometerKm} กม.`
    );
  }

  const actualDistanceKm = input.returnOdometerKm - input.departureOdometerKm;

  let variancePct = 0;
  if (input.estimatedDistanceKm > 0) {
    variancePct = Number(
      (((actualDistanceKm - input.estimatedDistanceKm) / input.estimatedDistanceKm) * 100).toFixed(2)
    );
  }

  const varianceFlag = Math.abs(variancePct) > threshold || warnings.length > 0;
  if (Math.abs(variancePct) > threshold) {
    warnings.push(
      `ระยะทางจริงต่างจากระยะทางประเมิน ${variancePct > 0 ? "+" : ""}${variancePct}% (เกินเกณฑ์ ±${threshold}%)`
    );
  }

  return {
    valid: true,
    actualDistanceKm,
    variancePct,
    varianceFlag,
    warnings,
  };
}

/**
 * Checks whether an official delegation order (ผู้รักษาราชการแทน) is currently active.
 */
export function isDelegationActive(
  delegation: { isActive: boolean; effectiveFrom: Date; expiresAt: Date },
  now = new Date()
): boolean {
  return (
    delegation.isActive &&
    now.getTime() >= delegation.effectiveFrom.getTime() &&
    now.getTime() <= delegation.expiresAt.getTime()
  );
}

/**
 * Enforces the 4-stage approval progression before departure:
 * Requester -> Fleet Controller -> Supervisor/Deputy -> Director -> APPROVED
 * Supports active delegation (ผู้รักษาราชการแทน) via delegatedLevel.
 */
export function getNextApprovalTransition(
  currentStatus: RequestStatus,
  actorRole: UserRole,
  approverLevel: ApproverLevel,
  delegatedLevel: ApproverLevel = null
): { allowed: boolean; nextStatus?: RequestStatus; stepName?: string; error?: string } {
  const effectiveLevel = approverLevel ?? delegatedLevel;

  if (currentStatus === "PENDING_CONTROLLER") {
    if (actorRole !== "FLEET_CONTROLLER") {
      return {
        allowed: false,
        error: "ขั้นตอนนี้ต้องดำเนินการโดยผู้ควบคุมยานพาหนะ (FLEET_CONTROLLER)",
      };
    }
    return {
      allowed: true,
      nextStatus: "PENDING_SUPERVISOR",
      stepName: "FLEET_CONTROLLER_REVIEW",
    };
  }

  if (currentStatus === "PENDING_SUPERVISOR") {
    const canAct =
      (actorRole === "APPROVER" && effectiveLevel === "SUPERVISOR_DEPUTY") ||
      delegatedLevel === "SUPERVISOR_DEPUTY";
    if (!canAct) {
      return {
        allowed: false,
        error: "ขั้นตอนนี้ต้องดำเนินการโดยหัวหน้างาน/รองผู้อำนวยการ (หรือผู้รักษาราชการแทน)",
      };
    }
    return {
      allowed: true,
      nextStatus: "PENDING_DIRECTOR",
      stepName: "SUPERVISOR_DEPUTY_APPROVAL",
    };
  }

  if (currentStatus === "PENDING_DIRECTOR") {
    const canAct =
      (actorRole === "APPROVER" && effectiveLevel === "DIRECTOR") ||
      delegatedLevel === "DIRECTOR";
    if (!canAct) {
      return {
        allowed: false,
        error: "ขั้นตอนนี้ต้องอนุมัติโดยผู้อำนวยการ (หรือผู้รักษาราชการแทน)",
      };
    }
    return {
      allowed: true,
      nextStatus: "APPROVED",
      stepName: "DIRECTOR_FINAL_APPROVAL",
    };
  }

  return {
    allowed: false,
    error: `สถานะ ${currentStatus} ไม่อยู่ในขั้นตอนรออนุมัติ`,
  };
}

export function calculateFuelBahtPerKm(totalBaht: number, distanceKm: number): number | null {
  if (distanceKm <= 0 || totalBaht <= 0) return null;
  return Number((totalBaht / distanceKm).toFixed(2));
}

export type ExpiryStatus = "EXPIRED" | "EXPIRING_SOON" | "OK" | "NONE";

/**
 * Evaluates insurance / Act (พ.ร.บ.) / vehicle inspection expiry date against a 30-day warning window.
 */
export function evaluateExpiryStatus(
  dateStr: string | null | undefined,
  now = new Date(),
  warningDays = 30
): { status: ExpiryStatus; daysRemaining: number | null } {
  if (!dateStr) return { status: "NONE", daysRemaining: null };
  const target = new Date(`${dateStr}T23:59:59+07:00`);
  if (Number.isNaN(target.getTime())) return { status: "NONE", daysRemaining: null };

  const diffMs = target.getTime() - now.getTime();
  const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (daysRemaining < 0) return { status: "EXPIRED", daysRemaining };
  if (daysRemaining <= warningDays) return { status: "EXPIRING_SOON", daysRemaining };
  return { status: "OK", daysRemaining };
}
