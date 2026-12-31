import { z } from "zod";

export const createVehicleRequestSchema = z.object({
  vehicleId: z.string().uuid("กรุณาเลือกรถราชการ"),
  routeCatalogId: z.string().uuid().optional().or(z.literal("")),
  destination: z.string().min(3, "กรุณาระบุปลายทางอย่างน้อย 3 ตัวอักษร").max(500),
  purpose: z.string().min(5, "กรุณาระบุวัตถุประสงค์อย่างน้อย 5 ตัวอักษร"),
  passengerCount: z.coerce.number().int().min(0).max(20),
  passengerNames: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
  driverName: z.string().max(255).optional().default(""),
  estimatedDistanceKm: z.coerce.number().positive("ระยะทางประเมินต้องมากกว่า 0"),
  departureAt: z.string().min(1, "กรุณาระบุวัน-เวลาออกเดินทาง"),
  returnAt: z.string().min(1, "กรุณาระบุวัน-เวลากลับ"),
  overnightParking: z.enum(["IN_CAMPUS", "OFF_CAMPUS_APPROVED"]).default("IN_CAMPUS"),
  overnightLocation: z.string().max(500).optional().default(""),
  isEmergencyRetroactive: z.boolean().default(false),
  emergencyReason: z.string().max(1000).optional().default(""),
  overrideReason: z.string().max(1000).optional().default(""),
});

export const voidOrCancelSchema = z.object({
  requestId: z.string().uuid(),
  targetStatus: z.enum(["VOID", "CANCELLED"]),
  reason: z.string().min(5, "กรุณาระบุเหตุผลอย่างน้อย 5 ตัวอักษร").max(1000),
});

export const approvalDecisionSchema = z.object({
  requestId: z.string().uuid(),
  decision: z.enum(["APPROVE", "REJECT", "RETURN_FOR_REVISION"]),
  comment: z.string().max(1000).optional().default(""),
  assignedVehicleId: z.string().uuid().optional().or(z.literal("")),
  assignedDriverId: z.string().uuid().optional().or(z.literal("")),
  driverName: z.string().max(255).optional().default(""),
});
