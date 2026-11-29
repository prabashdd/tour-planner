/**
 * The costing sheet (ADR 0007) is switched off until its figures agree with the step-by-step planner (ADR 0057). Set COSTING_SHEET_ENABLED=true
 * in the environment to bring it back: the view switch, "Start in the costing sheet" and the sheet page all follow this one switch. The tests turn it on.
 */
export function costingSheetEnabled(): boolean {
  return process.env.COSTING_SHEET_ENABLED === "true";
}
