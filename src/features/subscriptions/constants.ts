/** Días después del vencimiento en que el módulo sigue funcionando completo, con un aviso. */
export const GRACE_DAYS = 5

/** Desde cuántos días antes del vencimiento se avisa que el pago está por vencer. */
export const EXPIRY_WARNING_DAYS = 7

/** Meses que se pueden pagar de una vez. */
export const MAX_MONTHS = 12

/** Cuánto vive una orden de pago sin pagarse antes de vencer. */
export const ORDER_TTL_HOURS = 24

/**
 * Días de prueba gratis al activar un módulo por primera vez. 0 = sin prueba.
 * Una prueba no es un pago: simplemente otorga `paid_until = hoy + TRIAL_DAYS` sin pasar por una orden.
 */
export const TRIAL_DAYS = 0
