/**
 * settings - public API (isomorphic).
 *
 * Owns: typed, validated, audited, Head Office-editable configuration (company profile and letterhead, USD/LKR rate,
 * tax %, outside-meal km and per-km rate, markup threshold, quotation validity, invoice numbering, rate-sync
 * configuration, notification options, sign-in rules, demo-data switch). Secrets are never stored here.
 * Reading and saving values is in ./server.
 */
export { SETTING_DEFINITIONS, SETTING_GROUPS, findDefinition } from "./definitions";
export type { SettingDefinition, SettingGroupId, SettingKey, SettingType, SettingValue } from "./definitions";
export { parseSettingValue, toFormValue } from "./validate";
export type { ParseResult } from "./validate";
