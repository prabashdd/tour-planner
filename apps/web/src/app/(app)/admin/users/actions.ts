"use server";

import { redirect } from "next/navigation";
import { notifySoon } from "@/lib/notify";
import {
  assignCompany,
  changeUserRole,
  createUser,
  requirePermission,
  resetTwoFactor,
  sendPasswordResetLink,
  setUserActive,
  updateUserProfile,
  verifyUser,
} from "@/modules/identity/server";
import { PERMISSIONS, isRole } from "@/modules/identity";
import { optionalText, text, toFormState, type FormState } from "@/lib/form-state";

export async function createUserAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  if (text(formData, "password") !== text(formData, "confirmPassword")) {
    return { ok: false, message: "Please correct the highlighted fields.", fieldErrors: { confirmPassword: "The two passwords do not match." } };
  }
  let id: string;
  try {
    const created = await createUser(actor, {
      firstName: text(formData, "firstName"),
      lastName: text(formData, "lastName"),
      username: text(formData, "username"),
      email: text(formData, "email"),
      phone: optionalText(formData, "phone"),
      password: text(formData, "password"),
      role: text(formData, "role"),
      companyId: optionalText(formData, "companyId"),
    });
    id = created.id;
  } catch (error) {
    return toFormState(error, formData);
  }
  redirect(`/admin/users/${id}`);
}

export async function verifyUserAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  try {
    await verifyUser(actor, text(formData, "id"));
  } catch (error) {
    return toFormState(error);
  }
  return { ok: true, message: "The user is verified." };
}

export async function setActiveAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const active = text(formData, "active") === "true";
  try {
    await setUserActive(actor, text(formData, "id"), active);
  } catch (error) {
    return toFormState(error);
  }
  return { ok: true, message: active ? "The user is active again." : "The user is deactivated and signed out." };
}

export async function changeRoleAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  const role = text(formData, "role");
  try {
    if (!isRole(role)) return { ok: false, message: "Choose a role." };
    await changeUserRole(actor, text(formData, "id"), role);
  } catch (error) {
    return toFormState(error);
  }
  return { ok: true, message: "The role was changed." };
}

export async function assignCompanyAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  try {
    await assignCompany(actor, text(formData, "id"), optionalText(formData, "companyId") ?? null);
  } catch (error) {
    return toFormState(error);
  }
  return { ok: true, message: "The company was updated." };
}

export async function updateProfileAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  try {
    await updateUserProfile(actor, text(formData, "id"), {
      firstName: text(formData, "firstName"),
      lastName: text(formData, "lastName"),
      email: text(formData, "email"),
      phone: optionalText(formData, "phone"),
    });
  } catch (error) {
    return toFormState(error, formData);
  }
  return { ok: true, message: "The details were saved." };
}

export async function resetTwoFactorAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  try {
    await resetTwoFactor(actor, text(formData, "id"));
  } catch (error) {
    return toFormState(error);
  }
  return { ok: true, message: "Two-step sign-in was reset. They are signed out and will set up the authenticator app again at their next sign-in." };
}

export async function sendResetLinkAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const actor = await requirePermission(PERMISSIONS.USERS_MANAGE);
  try {
    await sendPasswordResetLink(actor, text(formData, "id"));
    notifySoon();
  } catch (error) {
    return toFormState(error);
  }
  return { ok: true, message: "A password reset link was queued for the user's email." };
}
