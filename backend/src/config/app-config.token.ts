/**
 * Injection token for the validated, typed environment.
 * Lives in its own file (no side effects) so importing it never runs env validation.
 */
export const APP_CONFIG = 'APP_CONFIG';
