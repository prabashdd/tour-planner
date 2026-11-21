import type { FormState } from "@/lib/form-state";
import { Alert } from "./layout";

/** The form-level result of an action: success or a problem not tied to one field. */
export function FormMessage({ state }: { state: FormState }) {
  if (!state.message) return null;
  return <Alert tone={state.ok ? "success" : "error"}>{state.message}</Alert>;
}
