import { useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, Box, Button, Checkbox, CircularProgress, FormControlLabel, Stack, TextField, Typography } from "@mui/material";
import LockResetOutlinedIcon from "@mui/icons-material/LockResetOutlined";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import AccessTimeOutlinedIcon from "@mui/icons-material/AccessTimeOutlined";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";
import { Link as RouterLink, useLocation, useNavigate } from "react-router-dom";
import RecoveryLayout from "../components/auth/RecoveryLayout";
import { useLanguage } from "../context/LanguageContext";
import { useAuth } from "../hooks/useAuth";
import { TranslationKey } from "../i18n/translations";
import { resetPasswordSchema, ResetPasswordData } from "../schemas/passwordResetSchema";
import { confirmPasswordReset, isInvalidResetLink, passwordValidationError, recoveryErrorKey, validateResetLink } from "../api/services/PasswordResetService";

export default function ResetPassword() {
  const { t, language } = useLanguage();
  const { clearSession } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const complete = location.state?.passwordResetComplete === true;
  const [showPassword, setShowPassword] = useState(false);
  const credentials = useMemo(() => {
    const params = new URLSearchParams(location.hash.slice(1));
    return { uid: params.get("uid") || "", token: params.get("token") || "" };
  }, [location.hash]);
  const hasCredentials = !!credentials.uid && !!credentials.token;
  const link = useQuery({
    queryKey: ["password-reset-link", credentials.uid, credentials.token],
    queryFn: () => validateResetLink(credentials), enabled: hasCredentials && !complete,
    retry: false, refetchOnWindowFocus: false, gcTime: 0,
  });
  const { control, handleSubmit, reset } = useForm<ResetPasswordData>({
    resolver: zodResolver(resetPasswordSchema), defaultValues: { password: "", confirmPassword: "" },
  });
  const mutation = useMutation({
    mutationFn: (data: ResetPasswordData) => confirmPasswordReset(credentials, data.password, data.confirmPassword, language),
    onSuccess: () => {
      reset();
      clearSession();
      navigate("/auth/reset-password", { replace: true, state: { passwordResetComplete: true } });
    },
    gcTime: 0,
  });

  if (complete) return (
    <RecoveryLayout title={t("reset_success_title")} description={t("reset_success_desc")} icon={<CheckCircleOutlineIcon />} showBack={false}>
      <Button component={RouterLink} to="/auth/sign-in" variant="contained" sx={{ py: 1.2 }}>{t("reset_back_to_sign_in")}</Button>
    </RecoveryLayout>
  );

  const invalid = !hasCredentials || isInvalidResetLink(link.error) || isInvalidResetLink(mutation.error);
  if (invalid) return (
    <RecoveryLayout title={t("reset_expired_title")} description={t("reset_expired_desc")} icon={<AccessTimeOutlinedIcon />} warning>
      <Button component={RouterLink} to="/auth/forgot-password" variant="contained" sx={{ py: 1.2 }}>{t("reset_resend")}</Button>
    </RecoveryLayout>
  );

  return (
    <RecoveryLayout title={t("reset_password_title")} description={t("reset_password_desc")} icon={<LockResetOutlinedIcon />}>
      {link.isPending ? <Stack direction="row" spacing={1.5} role="status" alignItems="center"><CircularProgress size={20} /><Typography variant="body2">{t("reset_checking_link")}</Typography></Stack>
        : link.isError ? <Stack spacing={2}><Alert severity="error">{t(recoveryErrorKey(link.error))}</Alert><Button variant="outlined" onClick={() => void link.refetch()}>{t("reset_retry")}</Button></Stack>
        : <Box component="form" noValidate onSubmit={handleSubmit(data => mutation.mutate(data))}>
          <Stack spacing={3}>
            {mutation.isError && <Alert severity="error">{passwordValidationError(mutation.error) || t(recoveryErrorKey(mutation.error))}</Alert>}
            <Controller name="password" control={control} render={({ field, fieldState: { error } }) => (
              <TextField {...field} id="recovery-password" label={t("reset_new_password")} type={showPassword ? "text" : "password"}
                autoComplete="new-password" autoFocus fullWidth size="small" disabled={mutation.isPending}
                error={!!error} helperText={error ? t(error.message as TranslationKey) : t("reset_password_rules")} />
            )} />
            <Controller name="confirmPassword" control={control} render={({ field, fieldState: { error } }) => (
              <TextField {...field} id="recovery-confirm-password" label={t("confirm_password")} type={showPassword ? "text" : "password"}
                autoComplete="new-password" fullWidth size="small" disabled={mutation.isPending}
                error={!!error} helperText={error ? t(error.message as TranslationKey) : undefined} />
            )} />
            <FormControlLabel control={<Checkbox checked={showPassword} onChange={event => setShowPassword(event.target.checked)} size="small" />}
              label={<Typography variant="body2" color="text.secondary">{t("reset_show_password")}</Typography>} />
            <Button type="submit" variant="contained" disabled={mutation.isPending} sx={{ py: 1.2 }}>{t(mutation.isPending ? "reset_saving" : "reset_save_password")}</Button>
          </Stack>
        </Box>}
    </RecoveryLayout>
  );
}
