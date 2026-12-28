import { useEffect, useRef, useState } from "react";
import {
  Alert, Box, Button, Checkbox, CircularProgress, FormControlLabel, MenuItem,
  Stack, TextField, Typography,
} from "@mui/material";
import { isAxiosError } from "axios";
import dayjs, { Dayjs } from "dayjs";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { viVN } from "@mui/x-date-pickers/locales/viVN";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSnackbar } from "notistack";
import { useSearchParams } from "react-router-dom";
import { TypeOption } from "../../enums/Enums";
import { ReviewedInvoice, useInvoice } from "../../hooks/api/useInvoice";
import { useLabels } from "../../hooks/api/useLabels";
import { BankInstitutions } from "../../models/Invoices";
import { typeOptionMask } from "../../models/Transaction";
import { invoiceFilesSchema } from "../../schemas/invoiceImportSchema";
import { useLanguage } from "../../context/LanguageContext";
import { useFinance } from "../../context/FinanceContext";
import { formatCurrency, parseCurrencyInput } from "../../utils/utils";

type InvoiceDraft = Omit<ReviewedInvoice, "date"> & { date: Dayjs | null };

const blankInvoice: InvoiceDraft = { title: "", value: "", date: null };

function invoiceAmount(value: string) {
  const amount = parseCurrencyInput(value);
  return /^\d{1,13}(?:\.\d{1,2})?$/.test(amount) && Number(amount) > 0 ? amount : "";
}

function NewInvoiceForm() {
  const { language, dateFormat, t } = useLanguage();
  const { wallets, walletId } = useFinance();
  const wallet = wallets.find(({ id }) => id === walletId);
  const queryClient = useQueryClient();
  const { uploadInvoices, previewInvoices } = useInvoice();
  const { getLabels } = useLabels();
  const { data: labels } = useQuery({ queryKey: ["labels"], queryFn: getLabels });
  const { enqueueSnackbar } = useSnackbar();
  const [, setSearchParams] = useSearchParams();

  const [files, setFiles] = useState<FileList | null>(null);
  const [fileError, setFileError] = useState("");
  const [institution, setInstitution] = useState(BankInstitutions.GENERAL_VN);
  const [allowCloud, setAllowCloud] = useState(false);
  const [type, setType] = useState(TypeOption.EXPENSE);
  const [drafts, setDrafts] = useState<InvoiceDraft[]>([]);
  const [duplicateIndexes, setDuplicateIndexes] = useState<number[]>([]);
  const [confirmedDuplicates, setConfirmedDuplicates] = useState<number[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState<"idle" | "complete" | "partial" | "error">("idle");
  const scanRef = useRef<AbortController | null>(null);
  const submissionRef = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => () => scanRef.current?.abort(), []);

  async function scan(selectedFiles: FileList) {
    scanRef.current?.abort();
    const controller = new AbortController();
    scanRef.current = controller;
    setScanStatus("idle");
    setIsScanning(true);
    try {
      const results = await previewInvoices({ invoices: selectedFiles, institution, allowCloud, signal: controller.signal });
      if (controller.signal.aborted) return;
      if (results.length !== selectedFiles.length) throw new Error("Incomplete invoice preview");
      const next = results.map((item) => ({
        title: item.value != null || item.date ? item.title : "",
        value: item.value != null ? formatCurrency(item.value) : "",
        date: item.date ? dayjs(item.date) : null,
      }));
      setDrafts(next);
      setScanStatus(next.every(({ title, value, date }) => title.trim() && invoiceAmount(value) && date?.isValid())
        ? "complete" : "partial");
    } catch {
      if (!controller.signal.aborted) setScanStatus("error");
    } finally {
      if (!controller.signal.aborted) setIsScanning(false);
    }
  }

  function selectFiles(selectedFiles: FileList | null) {
    scanRef.current?.abort();
    submissionRef.current = null;
    setFiles(null);
    setFileError("");
    setDrafts([]);
    setDuplicateIndexes([]);
    setConfirmedDuplicates([]);
    setIsScanning(false);
    setScanStatus("idle");
    if (!selectedFiles?.length) return;
    const result = invoiceFilesSchema.safeParse(selectedFiles);
    if (!result.success) {
      const message = result.error.issues[0].message;
      setFileError(t(message === "err_file_count" || message === "err_file_size" ? message : "err_file_type"));
      return;
    }
    setFiles(selectedFiles);
    void scan(selectedFiles);
  }

  function editDraft(index: number, changes: Partial<InvoiceDraft>) {
    setDrafts((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, ...changes } : item));
  }

  const { mutate, isPending, error, reset } = useMutation({
    mutationFn: uploadInvoices,
    onError: (failure, batch) => {
      if (!isAxiosError<{ code: string; indices?: number[] }>(failure)) return;
      const payload = failure.response?.data;
      if (payload?.code !== "duplicate_invoice" || !files) return;
      const originalFiles = Array.from(files);
      const indexes = (payload.indices ?? []).map(index => originalFiles.indexOf(batch.invoices[index])).filter(index => index >= 0);
      setDuplicateIndexes(previous => [...new Set([...previous, ...indexes])]);
    },
    onSuccess: ({ imported = [] }) => {
      for (const key of ["transactions", "wallet", "wallets", "cashflow_forecast", "report_summary", "report_transactions", "budgets", "budget_summary"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      setSearchParams((params) => {
        params.delete("invoice");
        return params;
      });
      enqueueSnackbar(t("invoice_review_saved", { count: imported.length }), { variant: "success" });
    },
  });

  const included = drafts.map((draft, index) => ({ draft, index })).filter(
    ({ index }) => !duplicateIndexes.includes(index) || confirmedDuplicates.includes(index)
  );
  const ready = files && drafts.length === files.length && included.length > 0 && included.every(
    ({ draft: { title, value, date } }) => title.trim() && invoiceAmount(value) && date?.isValid()
  );

  const duplicateFiles = isAxiosError<{ code: string; files?: string[] }>(error)
    && error.response?.data?.code === "duplicate_invoice"
    ? error.response.data.files ?? [] : [];

  function submit() {
    if (!files) {
      if (!fileError) setFileError(t("err_invoice_req"));
      return;
    }
    if (!ready || isScanning || isPending) return;
    const reviewedInvoices = included.map(({ index, draft }) => ({
      title: draft.title.trim(), value: invoiceAmount(draft.value), date: draft.date?.format("YYYY-MM-DD") ?? "",
      label_id: draft.label_id ?? null,
      allow_duplicate: confirmedDuplicates.includes(index),
    }));
    const signature = JSON.stringify({ walletId, type, indexes: included.map(({ index }) => index), reviewedInvoices });
    if (submissionRef.current?.signature !== signature) {
      const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, "0")
      ).join("");
      submissionRef.current = { signature, key };
    }
    mutate({
      invoices: included.map(({ index }) => files[index]), type, updateWallet: true,
      reviewedInvoices, idempotencyKey: submissionRef.current.key,
    });
  }

  return (
    <Box component="form" noValidate sx={{ width: 540, maxWidth: "100%", mt: 1 }}
      onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <Stack spacing={2}>
        <Typography variant="body2" color="text.secondary">
          {t("transaction_wallet_context", { name: wallet?.name ?? "" })}
        </Typography>
        <TextField select size="small" label={t("bank_institution")} value={institution}
          disabled={isScanning || isPending}
          onChange={(event) => setInstitution(event.target.value as BankInstitutions)}>
          {Object.values(BankInstitutions).map((bank) => <MenuItem key={bank} value={bank}>{bank}</MenuItem>)}
        </TextField>
        <FormControlLabel
          label={t("invoice_cloud_consent")}
          disabled={isScanning || isPending}
          slotProps={{ typography: { variant: "body2" } }}
          control={<Checkbox checked={allowCloud} onChange={event => setAllowCloud(event.target.checked)} />}
        />
        <TextField type="file" size="small" disabled={isPending} error={!!fileError}
          helperText={fileError || t("invoice_file_tip")}
          onChange={(event) => {
            reset();
            selectFiles((event.target as HTMLInputElement).files);
          }}
          inputProps={{
            multiple: true, accept: ".pdf,.png,.jpg,.jpeg,.webp", "aria-label": t("upload_invoice"),
          }}
        />
        {isScanning && <Stack role="status" direction="row" spacing={1} alignItems="center">
          <CircularProgress size={18} />
          <Typography variant="body2">{t("invoice_reading")}</Typography>
        </Stack>}
        {scanStatus === "error" && <Alert severity="error">{t("invoice_preview_error")}</Alert>}
        {scanStatus === "partial" && <Alert severity="warning">{t("invoice_preview_partial")}</Alert>}
        {scanStatus === "complete" && <Typography component="h3" variant="subtitle2">
          {t("invoice_review_heading")}
        </Typography>}
        {files && !isScanning && <Stack direction="row" flexWrap="wrap" useFlexGap gap={0.5}>
          <Button type="button" size="small" disabled={isPending} onClick={() => void scan(files)}>
            {t(scanStatus === "error" ? "retry_load" : "invoice_rescan")}
          </Button>
          {drafts.length === 0 && <Button type="button" size="small" disabled={isPending} onClick={() => {
            setDrafts(Array.from(files, () => ({ ...blankInvoice })));
            setScanStatus("idle");
          }}>{t("invoice_manual")}</Button>}
        </Stack>}
        {drafts.map((item, index) => (
          <Stack component="fieldset" key={index} spacing={1.5} disabled={isScanning || isPending}
            sx={{ minWidth: 0, m: 0, p: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
            <Typography component="legend" variant="body2" sx={{ maxWidth: "100%", overflowWrap: "anywhere" }}>
              {files?.[index]?.name}
            </Typography>
            {duplicateIndexes.includes(index) && (
              <FormControlLabel
                label={t("invoice_include_duplicate")}
                control={<Checkbox checked={confirmedDuplicates.includes(index)} onChange={event => {
                  const confirmed = event.target.checked;
                  setConfirmedDuplicates(previous => confirmed ? [...previous, index] : previous.filter(value => value !== index));
                }} />}
              />
            )}
            <TextField size="small" required fullWidth label={t("title")} value={item.title}
              disabled={isScanning || isPending} inputProps={{ maxLength: 100 }}
              onChange={(event) => editDraft(index, { title: event.target.value })} />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
              <TextField size="small" required fullWidth label={t("amount")} value={item.value}
                disabled={isScanning || isPending} inputProps={{ inputMode: "decimal" }}
                error={!!item.value && !invoiceAmount(item.value)}
                onChange={(event) => {
                  const raw = event.target.value;
                  editDraft(index, { value: /^[\d.,]*$/.test(raw) ? formatCurrency(raw) : raw });
                }} />
              <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale={language}
                localeText={language === "vi" ? viVN.components.MuiLocalizationProvider.defaultProps.localeText : undefined}>
                <DatePicker label={t("date")} value={item.date} format={dateFormat}
                  disabled={isScanning || isPending} onChange={(date) => editDraft(index, { date })}
                  slotProps={{ textField: { size: "small", required: true, fullWidth: true } }} />
              </LocalizationProvider>
            </Stack>
            <TextField select size="small" label={t("col_label")} value={item.label_id ?? ""} disabled={isPending || isScanning}
              onChange={event => editDraft(index, { label_id: event.target.value ? Number(event.target.value) : null })}>
              <MenuItem value="">{t("uncategorized")}</MenuItem>
              {labels?.map(label => <MenuItem key={label.id} value={label.id}>{label.name}</MenuItem>)}
            </TextField>
          </Stack>
        ))}
        <TextField select size="small" label={t("type")} value={type} disabled={isPending}
          onChange={(event) => setType(event.target.value as TypeOption)}>
          {Object.values(TypeOption).map((item) => <MenuItem key={item} value={item}>{typeOptionMask(item, language)}</MenuItem>)}
        </TextField>
        {duplicateFiles.length > 0 ? (
          <Alert severity="warning">
            {t("invoice_possible_duplicate", { files: duplicateFiles.join(", ") })}
          </Alert>
        ) : error && <Alert severity="error">{t("err_invoice_save")}</Alert>}
        <Button type="submit" variant="contained" disabled={isPending || isScanning || (!!files && !ready)}
          startIcon={isPending ? <CircularProgress size={16} color="inherit" /> : undefined}>
          {t(isPending ? "invoice_saving" : "import_btn")}
        </Button>
      </Stack>
    </Box>
  );
}

export default NewInvoiceForm;
