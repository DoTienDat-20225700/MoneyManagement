import { zodResolver } from "@hookform/resolvers/zod";
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle,
  InputAdornment, Stack, TextField, Typography,
} from "@mui/material";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { EditBalanceFormData, editBalanceFormSchema } from "../../schemas/editBalanceSchema";
import { useWallet } from "../../hooks/api/useWallet";
import { formatCurrency } from "../../utils/utils";
import { useLanguage } from "../../context/LanguageContext";
import { useSnackbar } from "notistack";
import { Wallet } from "../../models/Wallet";

function EditBalanceForm({ wallet, onClose }: { wallet: Wallet; onClose: () => void }) {
  const { t } = useLanguage();
  const { enqueueSnackbar } = useSnackbar();
  const queryClient = useQueryClient();
  const { updateWallet } = useWallet();
  const [previous] = useState(() => Number(wallet.current_amount));
  const previousText = `${previous < 0 ? "-" : ""}${formatCurrency(Math.abs(previous))}`;
  const { handleSubmit, control, watch, formState: { isValid } } = useForm<EditBalanceFormData>({
    resolver: zodResolver(editBalanceFormSchema),
    mode: "onChange",
    defaultValues: { balance: previousText },
  });

  const { mutate, isPending, error } = useMutation({
    mutationFn: updateWallet,
    onSuccess: () => {
      for (const key of ["wallet", "wallets", "cashflow_forecast", "report_summary", "report_transactions"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      enqueueSnackbar(t("balance_updated"), { variant: "success" });
      onClose();
    },
    onError: (requestError) => {
      if (isAxiosError(requestError) && requestError.response?.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      }
    },
  });

  const value = watch("balance");
  const parsed = editBalanceFormSchema.safeParse({ balance: value });
  const changed = parsed.success && Number(parsed.data.balance) !== previous;
  const status = isAxiosError(error) ? error.response?.status : undefined;
  const balanceChanged = status === 409;
  const balanceError = balanceChanged ? "balance_stale"
    : status === 422 && wallet.wallet_type === "CREDIT" ? "balance_credit_invalid" : "err_balance_update";

  return (
    <Dialog open onClose={isPending ? undefined : onClose} fullWidth maxWidth="xs" aria-labelledby="edit-balance-title">
      <DialogTitle id="edit-balance-title">{t("edit_balance")}</DialogTitle>
      <form onSubmit={handleSubmit(({ balance }) => {
        if (changed && !balanceChanged && !isPending) mutate({ value: balance, previous });
      })}>
        <DialogContent>
          <Stack spacing={2}>
            <Typography color="text.secondary" variant="body2">
              {t("transaction_wallet_context", { name: wallet.name })}
            </Typography>
            <Controller
              name="balance"
              control={control}
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  autoFocus
                  fullWidth
                  disabled={isPending}
                  label={t("balance_new")}
                  error={!!fieldState.error}
                  helperText={fieldState.error ? t("balance_invalid") : undefined}
                  onChange={({ target }) => {
                    const raw = target.value;
                    field.onChange(/^-?[\d.,]*$/.test(raw)
                      ? `${raw.startsWith("-") ? "-" : ""}${formatCurrency(raw)}`
                      : raw);
                  }}
                  inputProps={{ inputMode: "decimal" }}
                  InputProps={{ endAdornment: <InputAdornment position="end">đ</InputAdornment> }}
                />
              )}
            />
            <Typography variant="body2">
              {t("balance_comparison", { previous: `${previousText}đ`, next: parsed.success ? `${value}đ` : "—" })}
            </Typography>
            {error && <Alert severity="error">{t(balanceError)}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={isPending} onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" variant="contained" disabled={!isValid || !changed || isPending || balanceChanged}>
            {t("confirm_balance")}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export default EditBalanceForm;
