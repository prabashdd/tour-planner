"use server";

import { changeOwnPassword, requireUser, updateOwnProfile } from "@/modules/identity/server";
import { optionalText, text, toFormState, type FormState } from "@/lib/form-state";

export async function updateProfileAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  try {
    await updateOwnProfile(user, {
      firstName: text(formData, "firstName"),
      lastName: text(formData, "lastName"),
      email: text(formData, "email"),
      phone: optionalText(formData, "phone"),
    });
  } catch (error) {
    return toFormState(error, formData);
  }
  return { ok: true, message: "Your details were saved." };
}

export async function changePasswordAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (text(formData, "newPassword") !== text(formData, "confirmPassword")) {
    return { ok: false, message: "Please correct the highlighted fields.", fieldErrors: { confirmPassword: "The two passwords do not match." } };
  }
  try {
    await changeOwnPassword(user, text(formData, "currentPassword"), text(formData, "newPassword"));
  } catch (error) {
    return toFormState(error, formData);
  }
  return { ok: true, message: "Your password was changed. You were signed out on your other devices." };
}
