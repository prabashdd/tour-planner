/**
 * settings - public API.
 *
 * Owns: typed, validated, audited, Head Office-editable configuration (company profile and letterhead, USD/LKR rate,
 * tax %, outside-meal km and per-km rate, markup threshold, quotation validity, invoice numbering, seasons,
 * rate-sync configuration, notification options, demo-data switch). Phase 1. Secrets are never stored here.
 */
export const MODULE = "settings" as const;
