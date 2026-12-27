export type RecoveryInspection = { valid: false; reason: string } | { valid: true; days: number; active: number; cancelled: number; uidCount: number };
export function inspectPortugueseRecovery(body: string, context: { year: number; bridge?: string[]; stephen?: 'unrestricted' | 'active-cancelled' | 'cancelled-only' | 'absent' }): RecoveryInspection;
