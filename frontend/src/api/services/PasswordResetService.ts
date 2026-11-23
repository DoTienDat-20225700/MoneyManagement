import { isAxiosError } from "axios";
import { Language, TranslationKey } from "../../i18n/translations";
import { api } from "./Api";

export interface ResetCredentials { uid: string; token: string }

export async function requestPasswordReset(email: string, language: Language) {
  const response = await api.post<{ expires_in: number }>("/password-reset/", { email, language }, { timeout: 15000 });
  return response.data;
}

export async function validateResetLink(credentials: ResetCredentials) {
  await api.post("/password-reset/validate/", credentials, { timeout: 15000 });
  return true;
}

export async function confirmPasswordReset(credentials: ResetCredentials, password: string, confirmPassword: string, language: Language) {
  await api.post("/password-reset/confirm/", {
    ...credentials, password, confirm_password: confirmPassword, language,
  }, { withCredentials: true, timeout: 15000 });
}

export function isInvalidResetLink(error: unknown) {
  return isAxiosError(error) && error.response?.status === 400 && error.response.data?.code === "invalid_reset_link";
}

export function recoveryErrorKey(error: unknown): TranslationKey {
  if (isAxiosError(error) && !error.response) return "no_server_response";
  if (isAxiosError(error) && error.response?.status === 429) return "reset_rate_limit";
  return "reset_request_failed";
}

export function passwordValidationError(error: unknown): string | null {
  if (!isAxiosError(error) || error.response?.data?.code !== "invalid_password") return null;
  const messages: unknown = error.response.data.password;
  return Array.isArray(messages) && messages.every(message => typeof message === "string") ? messages.join(" ") : null;
}
