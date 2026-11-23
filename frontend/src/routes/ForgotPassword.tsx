import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Alert, Box, Button, Stack, TextField, Typography } from "@mui/material";
import KeyOutlinedIcon from "@mui/icons-material/KeyOutlined";
import MarkEmailReadOutlinedIcon from "@mui/icons-material/MarkEmailReadOutlined";
import { useMutation } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";
import RecoveryLayout from "../components/auth/RecoveryLayout";
import { useLanguage } from "../context/LanguageContext";
import { TranslationKey } from "../i18n/translations";
import { forgotPasswordSchema, ForgotPasswordData } from "../schemas/passwordResetSchema";
import { recoveryErrorKey, requestPasswordReset } from "../api/services/PasswordResetService";

export default function ForgotPassword() {
  const { t, language } = useLanguage();
  const [sent, setSent] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [minutes, setMinutes] = useState(30);
  const { control, handleSubmit, getValues } = useForm<ForgotPasswordData>({
    resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: "" },
  });
  const mutation = useMutation({
    mutationFn: (data: ForgotPasswordData) => requestPasswordReset(data.email, language),
    onSuccess: data => { setSent(true); setSeconds(60); setMinutes(Math.ceil(data.expires_in / 60)); },
  });
  useEffect(() => {
    if (!seconds) return;
    const timer = window.setTimeout(() => setSeconds(value => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  return (
    <RecoveryLayout title={t(sent ? "reset_check_email" : "forgot_password")}
      description={t(sent ? "reset_email_sent_desc" : "forgot_password_desc")}
      icon={sent ? <MarkEmailReadOutlinedIcon /> : <KeyOutlinedIcon />}>
      {mutation.isError && <Alert severity="error">{t(recoveryErrorKey(mutation.error))}</Alert>}
      {sent ? (
        <Stack spacing={3} aria-live="polite">
          <Typography variant="body2" color="text.secondary">{t("reset_email_help", { minutes })}</Typography>
          <Button variant="contained" disabled={seconds > 0 || mutation.isPending}
            onClick={() => mutation.mutate(getValues())} sx={{ py: 1.2 }}>
            {mutation.isPending ? t("reset_sending") : seconds > 0 ? t("reset_resend_countdown", { seconds }) : t("reset_resend")}
          </Button>
          <Button onClick={() => { setSent(false); mutation.reset(); }} sx={{ alignSelf: "center", color: "success.light" }}>
            {t("reset_change_email")}
          </Button>
        </Stack>
      ) : (
        <Box component="form" noValidate onSubmit={handleSubmit(data => mutation.mutate(data))}>
          <Stack spacing={3}>
            <Controller name="email" control={control} render={({ field, fieldState: { error } }) => (
              <TextField {...field} id="recovery-email" type="email" label={t("email")} autoComplete="email" autoFocus fullWidth size="small"
                disabled={mutation.isPending} error={!!error} helperText={error ? t(error.message as TranslationKey) : undefined} />
            )} />
            <Button type="submit" variant="contained" disabled={mutation.isPending} sx={{ py: 1.2 }}>
              {t(mutation.isPending ? "reset_sending" : "reset_send_link")}
            </Button>
          </Stack>
        </Box>
      )}
    </RecoveryLayout>
  );
}
