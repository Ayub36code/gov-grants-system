// ═══════════════════════════════════════════════════════════════
// STRATEGIES & GUARDS
// ═══════════════════════════════════════════════════════════════

// ── interfaces/jwt-payload.interface.ts
export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  twoFactorPending?: boolean;
  iat?: number;
  exp?: number;
}
