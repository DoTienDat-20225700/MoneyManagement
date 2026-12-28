import { useFinance } from '../../context/FinanceContext';
import { currentCycle } from '../../utils/cycles';
import { useState, useEffect, useRef } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import AddIcon from "@mui/icons-material/Add";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import {
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControl,
  FormControlLabel,
  FormGroup,
  FormLabel,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Radio,
  RadioGroup,
  TextField,
  Typography,
} from "@mui/material";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { viVN } from "@mui/x-date-pickers/locales/viVN";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { useSnackbar } from "notistack";
import { Controller, useForm } from "react-hook-form";
import { useSearchParams } from "react-router-dom";
import { TypeOption } from "../../enums/Enums";
import { useTransactions } from "../../hooks/api/useTransactions";
import { useBudgets } from "../../hooks/api/useBudgets";
import { BudgetImpactResponse } from "../../models/CategoryBudget";
import { typeOptionMask } from "../../models/Transaction";
import {
  NewTransactionFormData,
  NewTransactionFormInput,
  newTransactionFormSchema,
} from "../../schemas/newTransactionSchema";
import { formatCurrency, formatValue } from "../../utils/utils";
import AsyncAutocomplete from "../AsyncAutocomplete";
import { useLanguage } from "../../context/LanguageContext";
import RebalanceSuggestionDialog from "../modals/RebalanceSuggestionDialog";
import { paletteTokens } from "../../theme";

export interface NewTransactionFormProps {
  isEdit?: boolean;
}

function NewTransactionForm({ isEdit = false }: NewTransactionFormProps = {}) {
  const { language, dateFormat, t } = useLanguage();
  const { profile, wallets, walletId } = useFinance();
  const walletName = wallets.find((wallet) => wallet.id === walletId)?.name;
  const queryClient = useQueryClient();
  const { createTransaction } = useTransactions();
  const { checkBudgetImpact } = useBudgets();
  const { enqueueSnackbar } = useSnackbar();
  const [_, setSearchParams] = useSearchParams();
  const {
    handleSubmit,
    control,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<NewTransactionFormInput, any, NewTransactionFormData>({
    resolver: zodResolver(newTransactionFormSchema),
    defaultValues: {
      title: "",
      value: "",
      label: null,
      date: dayjs(),
      type: TypeOption.EXPENSE,
      updateWallet: true,
      recurring: false,
      amount: 1,
      duration: "MONTHS",
    },
  });

  const isRecurring = watch("recurring");
  const watchedType = watch("type");
  const watchedLabel = watch("label");
  const watchedValue = watch("value");
  const watchedDate = watch("date");

  const [budgetImpact, setBudgetImpact] = useState<BudgetImpactResponse | null>(null);
  const [showRebalanceDialog, setShowRebalanceDialog] = useState(false);
  const [savedOverspentData, setSavedOverspentData] = useState<{
    labelId: number;
    labelName: string;
    deficit: number;
    month: number;
    year: number;
  } | null>(null);

  const savedOverspentRef = useRef<{
    labelId: number;
    labelName: string;
    deficit: number;
    month: number;
    year: number;
  } | null>(null);

  // Debounce 400ms check-impact when expense + label + value entered (chỉ áp dụng khi tạo mới, không áp dụng khi sửa)
  useEffect(() => {
    if (isEdit || watchedType !== TypeOption.EXPENSE || !watchedLabel || !watchedValue) {
      setBudgetImpact(null);
      return;
    }

    const cleanVal = String(watchedValue).replace(/\./g, "").replace(/,/g, ".").trim();
    const numVal = Number(cleanVal);
    if (!numVal || isNaN(numVal) || numVal <= 0) {
      setBudgetImpact(null);
      return;
    }

    const handler = setTimeout(async () => {
      try {
        const dateIso = watchedDate ? dayjs(watchedDate).format("YYYY-MM-DD") : undefined;
        const res = await checkBudgetImpact({
          label_id: watchedLabel.id,
          value: numVal,
          date: dateIso,
        });
        setBudgetImpact(res);
      } catch (err) {
        console.error("Budget impact check error", err);
        setBudgetImpact(null);
      }
    }, 400);

    return () => clearTimeout(handler);
  }, [isEdit, watchedType, watchedLabel, watchedValue, watchedDate]);

  const { mutateAsync, isPending } = useMutation({
    mutationFn: createTransaction,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["transactions"],
      });
      queryClient.invalidateQueries({
        queryKey: ["wallet"],
      });
      void queryClient.invalidateQueries({ queryKey: ['wallets'] });
      void queryClient.invalidateQueries({ queryKey: ['cashflow_forecast'] });
      void queryClient.invalidateQueries({ queryKey: ['report_summary'] });
      void queryClient.invalidateQueries({ queryKey: ['report_transactions'] });
      queryClient.invalidateQueries({
        queryKey: ["budgets"],
      });
      queryClient.invalidateQueries({
        queryKey: ["budget_summary"],
      });
      enqueueSnackbar(t("transaction_created"), {
        variant: "success",
        autoHideDuration: 3000,
        anchorOrigin: { horizontal: "right", vertical: "bottom" },
      });

      if (!isEdit && savedOverspentRef.current && savedOverspentRef.current.deficit > 0) {
        setShowRebalanceDialog(true);
      } else {
        setSearchParams((state) => {
          state.delete("transaction");
          return state;
        });
      }
    },
    onError: (err: any) => {
      console.log(err);
      const serverMsg = err?.response?.data?.message;
      const errorMsg = !err?.response
        ? t("no_server_response")
        : typeof serverMsg === "string" && serverMsg.trim()
        ? serverMsg
        : t("err_transaction_create");
      enqueueSnackbar(errorMsg, {
        variant: "error",
        autoHideDuration: 3000,
        anchorOrigin: { horizontal: "right", vertical: "bottom" },
      });
    },
  });

  async function addNewTransaction(data: NewTransactionFormData) {
    if (
      data.type === TypeOption.EXPENSE &&
      budgetImpact?.has_budget &&
      budgetImpact?.status === "exceeded" &&
      data.label
    ) {
      const d = data.date ? dayjs(data.date) : dayjs();
      const overspentObj = {
        labelId: data.label.id,
        labelName: data.label.name,
        deficit: Number(budgetImpact.overspent_amount),
        month: currentCycle(profile.monthly_cycle_start_day, d).month,
        year: currentCycle(profile.monthly_cycle_start_day, d).year,
      };
      savedOverspentRef.current = overspentObj;
      setSavedOverspentData(overspentObj);
    } else {
      savedOverspentRef.current = null;
      setSavedOverspentData(null);
    }

    await mutateAsync({ transaction: data });
  }

  const handleCloseRebalanceDialog = () => {
    setShowRebalanceDialog(false);
    savedOverspentRef.current = null;
    setSavedOverspentData(null);
    setSearchParams((state) => {
      state.delete("transaction");
      return state;
    });
  };

  return (
    <Box
      component="form"
      onSubmit={handleSubmit(addNewTransaction)}
      sx={{
        display: "flex",
        flexDirection: "column",
        gap: 1.5,
        width: 500,
        maxWidth: "100%",
        mt: 0.5,
      }}
    >
      <Typography variant="body2" color="text.secondary">
        {t("transaction_wallet_context", { name: walletName ?? "" })}
      </Typography>
      <Controller
        name="title"
        control={control}
        render={({ field: { onChange, value } }) => (
          <TextField
            fullWidth
            autoFocus
            helperText={errors.title ? t("err_title_req") : undefined}
            error={!!errors.title}
            onChange={onChange}
            value={value ?? ""}
            label={t("title")}
            variant="outlined"
            size="small"
          />
        )}
      />
      <Box
        sx={{
          display: "flex",
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 1.5,
        }}
      >
        <Controller
          name="label"
          control={control}
          render={({ field: { onChange, value } }) => (
            <AsyncAutocomplete
              onChange={onChange}
              value={value}
              helperText={errors.label ? t("err_label_req") : undefined}
              error={!!errors.label}
            />
          )}
        />

        <Button
          variant="contained"
          onClick={() =>
            setSearchParams((state) => {
              if (!state.get("label")) state.set("label", "1");
              return state;
            })
          }
          aria-label={t("add_new_label")}
          sx={{ mt: 0.25 }}
        >
          <AddIcon />
        </Button>
      </Box>

      <Box
        sx={{
          display: "flex",
          flexDirection: { xs: "column", sm: "row" },
          alignItems: { xs: "stretch", sm: "flex-start" },
          gap: 1.5,
        }}
      >
        <Controller
          name="value"
          control={control}
          render={({ field: { onChange, value } }) => (
            <TextField
              fullWidth
              helperText={errors.value ? t("err_amount_req") : undefined}
              error={!!errors.value}
              onChange={(e) => {
                const formattedValue = formatCurrency(e.target.value);
                onChange(formattedValue);
              }}
              value={value ?? ""}
              label={t("amount")}
              variant="outlined"
              size="small"
              placeholder="0"
              inputProps={{ inputMode: "decimal" }}
              InputProps={{
                style: { fontSize: "14px", height: "40px" },
                endAdornment: (
                  <InputAdornment position="end">đ</InputAdornment>
                ),
              }}
            />
          )}
        />

        <Controller
          name="date"
          control={control}
          render={({ field: { onChange, value } }) => (
            <>
              <LocalizationProvider
                dateAdapter={AdapterDayjs}
                adapterLocale={language}
                localeText={language === "vi" ? viVN.components.MuiLocalizationProvider.defaultProps.localeText : undefined}
              >
                <DatePicker
                  label={t("date")}
                  format={dateFormat}
                  value={value}
                  onChange={onChange}
                  slotProps={{
                    textField: {
                      size: "small",
                      fullWidth: true,
                      error: !!errors.date,
                      helperText: errors.date ? t("err_date_req") : undefined,
                    },
                  }}
                />
              </LocalizationProvider>
            </>
          )}
        />
      </Box>

      {budgetImpact?.has_budget &&
        (budgetImpact.status === "approaching" ||
          budgetImpact.status === "exceeded") && (
          <Box
            sx={{
              p: 1.5,
              borderRadius: 2,
              backgroundColor:
                budgetImpact.status === "exceeded"
                  ? paletteTokens.tint.error12
                  : paletteTokens.tint.warning12,
              border: "1px solid",
              borderColor:
                budgetImpact.status === "exceeded"
                  ? paletteTokens.tint.error12
                  : paletteTokens.tint.warning12,
            }}
          >
            <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1 }}>
              {budgetImpact.status === "exceeded" ? (
                <ErrorOutlineIcon
                  sx={{ color: paletteTokens.error, fontSize: 20, mt: 0.2 }}
                />
              ) : (
                <WarningAmberIcon
                  sx={{ color: paletteTokens.warning, fontSize: 20, mt: 0.2 }}
                />
              )}
              <Box sx={{ flex: 1 }}>
                <Typography
                  variant="body2"
                  fontWeight={600}
                  color={
                    budgetImpact.status === "exceeded"
                      ? paletteTokens.error
                      : paletteTokens.warning
                  }
                >
                  {budgetImpact.status === "exceeded"
                    ? t("budget_exceeded_warning")
                        .replace("{percent}", String(budgetImpact.percent_after))
                        .replace(
                          "{overspent}",
                          formatValue(budgetImpact.overspent_amount)
                        )
                    : t("budget_approaching_warning").replace(
                        "{percent}",
                        String(budgetImpact.percent_after)
                      )}
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: "block", mt: 0.5 }}
                >
                  {t("budget_after_transaction")}{" "}
                  <strong style={{ color: paletteTokens.textPrimary }}>
                    {formatValue(budgetImpact.spent_after)}
                  </strong>{" "}
                  / {t("budget_limit_label")}{" "}
                  {formatValue(budgetImpact.budget_amount)}
                </Typography>
                <LinearProgress
                  variant="determinate"
                  value={Math.min(100, budgetImpact.percent_after)}
                  aria-label={t("budget_progress")}
                  aria-valuenow={Math.round(budgetImpact.percent_after)}
                  sx={{
                    height: 6,
                    borderRadius: 3,
                    mt: 1,
                    backgroundColor: "rgba(37, 89, 65, 0.36)",
                    "& .MuiLinearProgress-bar": {
                      backgroundColor:
                        budgetImpact.status === "exceeded"
                          ? paletteTokens.error
                          : paletteTokens.warning,
                      borderRadius: 3,
                    },
                  }}
                />
              </Box>
            </Box>
          </Box>
        )}

      <Controller
        name="type"
        control={control}
        render={({ field: { onChange, value, name } }) => (
          <FormControl>
            <FormLabel
              sx={{ mb: 1, "&.Mui-disabled": { color: paletteTokens.textSecondary } }}
              disabled={true}
            >
              {t("type")}
            </FormLabel>
            <RadioGroup
              defaultValue={TypeOption.EXPENSE}
              name={name}
              value={value}
              onChange={onChange}
            >
              {Object.values(TypeOption).map((item, i) => {
                return (
                  <FormControlLabel
                    key={i}
                    value={item}
                    control={<Radio />}
                    label={typeOptionMask(item, language)}
                    sx={{
                      backgroundColor: "rgba(37, 89, 65, 0.05)",
                      border: `1px solid ${paletteTokens.divider}`,
                      py: 0.75,
                      px: 1,
                      m: 0.25,
                      borderRadius: 2,
                    }}
                  />
                );
              })}
            </RadioGroup>
          </FormControl>
        )}
      />
      <Typography component="h6">{t("options")}</Typography>
      <FormGroup>
        <FormControlLabel
          control={
            <Controller
              name="updateWallet"
              control={control}
              render={({ field: { onChange, value, name } }) => (
                <Checkbox
                  name={name}
                  checked={value}
                  onChange={onChange}
                  inputProps={{ "aria-label": t("update_wallet") }}
                />
              )}
            />
          }
          label={t("update_wallet")}
        />
        <Typography variant="caption" color="text.secondary">{t('wallet_update_hint')}</Typography>
        <FormControlLabel
          control={
            <Controller
              name="recurring"
              control={control}
              render={({ field: { onChange, value, name } }) => (
                <Checkbox
                  name={name}
                  checked={value}
                  onChange={onChange}
                  inputProps={{ "aria-label": t("recurring_transaction") }}
                />
              )}
            />
          }
          label={t("recurring_transaction")}
        />
      </FormGroup>

      {isRecurring && (
        <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 1.5, maxWidth: 360 }}>
          <Controller
            name="amount"
            control={control}
            render={({ field: { onChange, value } }) => (
              <TextField
                type="number"
                size="small"
                label={t("recurrence_interval")}
                value={value ?? 1}
                onChange={(e) =>
                  onChange(Math.max(1, parseInt(e.target.value) || 1))
                }
                inputProps={{ min: 1 }}
                error={!!errors.amount}
                helperText={errors.amount ? t("err_recurrence_interval") : undefined}
              />
            )}
          />
          <Controller
            name="duration"
            control={control}
            render={({ field: { onChange, value } }) => (
              <TextField
                select
                size="small"
                label={t("recurrence_unit")}
                value={value ?? "MONTHS"}
                onChange={onChange}
              >
                <MenuItem value="DAYS">{t("days")}</MenuItem>
                <MenuItem value="WEEKS">{t("weeks")}</MenuItem>
                <MenuItem value="MONTHS">{t("months")}</MenuItem>
                <MenuItem value="YEARS">{t("years")}</MenuItem>
              </TextField>
            )}
          />
        </Box>
      )}

      <Button
        type="submit"
        variant="contained"
        disabled={isSubmitting || isPending}
        startIcon={isSubmitting || isPending ? <CircularProgress size={16} color="inherit" /> : null}
      >
        {isSubmitting || isPending ? t("loading") : t("add_transaction")}
      </Button>

      {savedOverspentData && (
        <RebalanceSuggestionDialog
          open={showRebalanceDialog}
          onClose={handleCloseRebalanceDialog}
          targetLabelId={savedOverspentData.labelId}
          targetLabelName={savedOverspentData.labelName}
          deficitAmount={savedOverspentData.deficit}
          month={savedOverspentData.month}
          year={savedOverspentData.year}
          onSuccess={handleCloseRebalanceDialog}
        />
      )}
    </Box>
  );
}

export default NewTransactionForm;
