import { WarningAmberRounded, EditOutlined, RepeatRounded, Close as CloseIcon } from "@mui/icons-material";
import {
  Box,
  Button,
  Chip,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormLabel,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  TextField,
  Skeleton,
  Stack,
  TablePagination,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { paletteTokens } from "../theme";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import {
  DataGrid,
  GridActionsCellItem,
  GridColDef,
  GridDeleteIcon,
  GridRowId,
  GridRowsProp,
  GridRowSelectionModel,
  viVN,
  enUS,
} from "@mui/x-data-grid";
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSnackbar } from "notistack";
import { useState } from "react";
import { useTransactions } from "../hooks/api/useTransactions";
import { useLabels } from "../hooks/api/useLabels";
import {
  Transaction,
  typeOptionColor,
  typeOptionMask,
} from "../models/Transaction";
import { TypeOption } from "../enums/Enums";
import dayjs from "dayjs";
import { formatCurrency, formatValue, parseCurrencyInput } from "../utils/utils";
import { useLanguage } from "../context/LanguageContext";

const DASHBOARD_MAX_ROWS = 3;
const UNDO_DELETE_MS = 6000;
const DELETE_TRANSACTION_KEY = ["delete_transaction"];

interface Props {
  data: Transaction[] | null;
  headOnly: boolean;
  limit?: number;
  hideActions?: boolean;
  defaultPageSize?: number;
  emptyMessage?: string;
  loading?: boolean;
}

function LatestTransactions(props: Props) {
  const { language, dateFormat, t } = useLanguage();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const queryClient = useQueryClient();
  const { deleteTransaction, updateTransaction } = useTransactions();
  const { getLabels } = useLabels();
  const { data: labels } = useQuery({
    queryKey: ["labels"],
    queryFn: getLabels,
  });
  const { enqueueSnackbar, closeSnackbar } = useSnackbar();

  // Read from the mutation cache so rows stay hidden after navigating or changing filters.
  const pendingDeleteIds = useMutationState({
    filters: { mutationKey: DELETE_TRANSACTION_KEY, status: "pending" },
    select: (mutation) => (mutation.state.variables as { transactionId: number }).transactionId,
  });
  const rows = props.data?.filter(({ id }) => !pendingDeleteIds.includes(id)) ?? null;

  // State for edit transaction dialog
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editItem, setEditItem] = useState<{
    id: number;
    title: string;
    value: number | string;
    type: string;
    date: string;
    labelId: number | string;
  } | null>(null);

  // Selection & bulk delete state
  const [rowSelectionModel, setRowSelectionModel] = useState<GridRowSelectionModel>([]);
  const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(props.defaultPageSize ?? 25);
  const localeText = language === "vi"
    ? viVN.components.MuiDataGrid.defaultProps.localeText
    : enUS.components.MuiDataGrid.defaultProps.localeText;
  const visibleRowIds = new Set(rows?.map(({ id }) => id));
  const selectedIds = rowSelectionModel.filter((id) => visibleRowIds.has(Number(id)));

  const bulkDeleteLabel =
    selectedIds.length === 1
      ? t("delete_selected_transactions_one")
      : t("delete_selected_transactions_other", { count: selectedIds.length });

  const handleBulkDelete = async () => {
    setIsBulkDeleting(true);
    try {
      for (const id of selectedIds) {
        await deleteTransaction({ transactionId: Number(id) });
      }
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["wallet"] });
      void queryClient.invalidateQueries({ queryKey: ['wallets'] });
      void queryClient.invalidateQueries({ queryKey: ['cashflow_forecast'] });
      void queryClient.invalidateQueries({ queryKey: ['report_summary'] });
      void queryClient.invalidateQueries({ queryKey: ['report_transactions'] });
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
      queryClient.invalidateQueries({ queryKey: ["budget_summary"] });
      queryClient.invalidateQueries({ queryKey: ["report_summary"] });
      queryClient.invalidateQueries({ queryKey: ["report_transactions"] });
      enqueueSnackbar(t("transaction_deleted"), {
        variant: "success",
        autoHideDuration: 3000,
        anchorOrigin: { horizontal: "right", vertical: "bottom" },
      });
      setRowSelectionModel([]);
      setConfirmBulkOpen(false);
    } catch {
      enqueueSnackbar(t("err_transaction_delete"), {
        variant: "error",
        autoHideDuration: 3000,
        anchorOrigin: { horizontal: "right", vertical: "bottom" },
      });
    } finally {
      setIsBulkDeleting(false);
    }
  };

  const deleteMutation = useMutation({
    mutationKey: DELETE_TRANSACTION_KEY,
    networkMode: "always",
    // The request waits for the snackbar to close, so undo never has to recreate the transaction.
    // shortcut: closing the tab or signing out before that keeps the transaction, move the delay server-side if that matters
    mutationFn: async ({ transactionId }: { transactionId: number }) => {
      const undone = await new Promise<boolean>((resolve) => {
        enqueueSnackbar(t("transaction_deleted"), {
          autoHideDuration: UNDO_DELETE_MS,
          disableWindowBlurListener: true,
          anchorOrigin: { horizontal: "right", vertical: "bottom" },
          action: (key) => (
            <Button color="inherit" size="small" onClick={() => { resolve(true); closeSnackbar(key); }}>
              {t("undo")}
            </Button>
          ),
          onClose: () => resolve(false),
        });
      });
      if (!undone) await deleteTransaction({ transactionId });
      return !undone;
    },
    onSuccess: (deleted) => {
      if (!deleted) return;
      void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      void queryClient.invalidateQueries({ queryKey: ["wallets"] });
      void queryClient.invalidateQueries({ queryKey: ["cashflow_forecast"] });
      void queryClient.invalidateQueries({ queryKey: ["budgets"] });
      void queryClient.invalidateQueries({ queryKey: ["budget_summary"] });
      void queryClient.invalidateQueries({ queryKey: ["report_summary"] });
      // Stay pending until the lists are refetched, otherwise the deleted row flashes back.
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ["transactions"] }),
        queryClient.invalidateQueries({ queryKey: ["report_transactions"] }),
      ]);
    },
    onError: () => {
      enqueueSnackbar(t("err_transaction_delete"), {
        variant: "error",
        autoHideDuration: 3000,
        anchorOrigin: { horizontal: "right", vertical: "bottom" },
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: updateTransaction,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["wallet"] });
      void queryClient.invalidateQueries({ queryKey: ['wallets'] });
      void queryClient.invalidateQueries({ queryKey: ['cashflow_forecast'] });
      void queryClient.invalidateQueries({ queryKey: ['report_summary'] });
      void queryClient.invalidateQueries({ queryKey: ['report_transactions'] });
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
      queryClient.invalidateQueries({ queryKey: ["budget_summary"] });
      queryClient.invalidateQueries({ queryKey: ["report_summary"] });
      queryClient.invalidateQueries({ queryKey: ["report_transactions"] });
      enqueueSnackbar(t("transaction_updated"), {
        variant: "success",
        autoHideDuration: 3000,
        anchorOrigin: { horizontal: "right", vertical: "bottom" },
      });
      setEditDialogOpen(false);
    },
    onError: () => {
      enqueueSnackbar(t("err_transaction_update"), {
        variant: "error",
        autoHideDuration: 3000,
        anchorOrigin: { horizontal: "right", vertical: "bottom" },
      });
    },
  });

  function handleOpenEdit(id: GridRowId) {
    const item = rows?.find((t) => t.id === Number(id));
    if (item) {
      const numVal =
        typeof item.value === "string"
          ? parseFloat(item.value)
          : Number(item.value);
      setEditItem({
        id: item.id,
        title: item.title,
        value: formatCurrency(isNaN(numVal) ? 0 : numVal),
        type: item.type || TypeOption.EXPENSE,
        date: dayjs(item.date).format("YYYY-MM-DD"),
        labelId: item.label?.id ?? "",
      });
      setEditDialogOpen(true);
    }
  }

  function handleSaveEdit() {
    if (!editItem) return;
    const trimmedTitle = editItem.title.trim();
    if (!trimmedTitle) {
      enqueueSnackbar(t("err_title_req"), { variant: "error" });
      return;
    }
    const parsedVal =
      typeof editItem.value === "string"
        ? Number(parseCurrencyInput(editItem.value))
        : Number(editItem.value);
    if (!parsedVal || parsedVal <= 0) {
      enqueueSnackbar(t("err_amount_req"), { variant: "error" });
      return;
    }
    updateMutation.mutate({
      transactionId: editItem.id,
      transaction: {
        title: trimmedTitle,
        value: parsedVal,
        type: editItem.type,
        date: editItem.date,
        label_id:
          editItem.labelId !== "" &&
          editItem.labelId !== undefined &&
          editItem.labelId !== null
            ? Number(editItem.labelId)
            : null,
      },
    });
  }

  const columns: GridColDef[] = [
    {
      field: "title",
      headerName: t("col_name"),
      flex: 1.5,
      minWidth: 180,
    },
    {
      field: "label",
      headerName: t("col_label"),
      flex: 1,
      minWidth: 140,
      renderCell: (params) => {
        if (params.value && params.value.name) {
          return (
            <Chip
              icon={
                <Box
                  component="span"
                  sx={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    backgroundColor: params.value.color || paletteTokens.primary,
                    ml: "6px !important",
                    mr: "-2px !important",
                  }}
                />
              }
              label={params.value.name}
              size="small"
              sx={{
                backgroundColor: "rgba(37, 89, 65, 0.05)",
                border: `1px solid ${paletteTokens.divider}`,
                color: "text.primary",
                fontSize: "12px",
              }}
            />
          );
        }
        return (
          <Chip
            label={t("uncategorized")}
            variant="outlined"
            size="small"
            sx={{
              color: paletteTokens.textSecondary,
              borderColor: paletteTokens.divider,
              borderStyle: "dashed",
            }}
          />
        );
      },
    },
    {
      field: "type",
      headerName: t("col_type"),
      width: 130,
      renderCell: (params) => {
        const { bgColor, color } = typeOptionColor(params.value);
        return (
          params.value && (
            <Chip
              label={typeOptionMask(params.value, language)}
              size="small"
              style={{ color, backgroundColor: bgColor }}
            />
          )
        );
      },
    },
    {
      field: "value",
      headerName: t("col_value"),
      width: 140,
      renderCell: (params) => {
        const isIncome = params.row?.type === TypeOption.EARNING || params.row?.type === "EARNING";
        const sign = isIncome ? "+" : "-";
        const color = isIncome ? paletteTokens.success : "text.primary";
        return (
          <Typography variant="body2" fontWeight={600} sx={{ color }}>
            {sign}{formatValue(params.value)}
          </Typography>
        );
      },
    },
    {
      field: "date",
      headerName: t("col_date"),
      width: 120,
    },
    ...(!props.hideActions
      ? [
          {
            field: "actions",
            type: "actions" as const,
            headerName: t("col_actions"),
            width: 100,
            cellClassName: "actions",
            getActions: ({ id, row }: { id: GridRowId; row?: any }) => {
              const itemTitle = row?.title || rows?.find((t) => t.id === Number(id))?.title || "";
              const deleteLabel = itemTitle
                ? `${t("delete_transaction")}: ${itemTitle}`
                : t("delete_transaction");
              const editLabel = itemTitle
                ? `${t("edit_transaction")}: ${itemTitle}`
                : t("edit_transaction");
              return [
                <GridActionsCellItem
                  icon={<EditOutlined sx={{ fontSize: 19 }} />}
                  label={editLabel}
                  onClick={() => handleOpenEdit(id)}
                  color="inherit"
                />,
                <GridActionsCellItem
                  icon={<GridDeleteIcon sx={{ fontSize: 19 }} />}
                  label={deleteLabel}
                  onClick={() => deleteMutation.mutate({ transactionId: Number(id) })}
                  color="inherit"
                />,
              ];
            },
          },
        ]
      : []),
    {
      field: "imported",
      headerName: "",
      width: 45,
      renderCell: (params) => {
        return (
          params.value && (
            <Tooltip title={t("imported_tooltip")}>
              <WarningAmberRounded color="warning" sx={{ fontSize: 20 }} />
            </Tooltip>
          )
        );
      },
    },
    {
      field: "recurrent",
      headerName: "",
      width: 45,
      renderCell: (params) => {
        if (!params.value) return null;
        const dur = params.row.duration ? String(params.row.duration).toLowerCase() : "";
        const durMap: { [key: string]: string } = {
          days: language === "vi" ? "ngày" : "days",
          weeks: language === "vi" ? "tuần" : "weeks",
          months: language === "vi" ? "tháng" : "months",
          years: language === "vi" ? "năm" : "years",
        };
        const durLabel = durMap[dur] || dur;
        const info = params.row.amount ? `${params.row.amount} ${durLabel}` : "";
        return (
          <Tooltip title={`${t("recurring_transaction")}${info ? ` (${info})` : ""}`}>
            <RepeatRounded color="info" sx={{ fontSize: 20 }} />
          </Tooltip>
        );
      },
    },
  ];

  function transformData(data: Transaction[] | null): GridRowsProp | [] {
    return data
      ? data.map((item) => ({
          id: item.id,
          title: item.title,
          label: item.label || "",
          type: item.type,
          value: item.value,
          date: dayjs(item.date).format(dateFormat),
          imported: item.imported || false,
          recurrent: item.recurrent || false,
          amount: item.amount,
          duration: item.duration,
        }))
      : [];
  }

  const transactions = rows ?? [];
  const currentPage = Math.min(pageIndex, Math.max(0, Math.ceil(transactions.length / pageSize) - 1));
  const visibleTransactions = props.headOnly
    ? transactions.slice(0, props.limit ?? DASHBOARD_MAX_ROWS)
    : transactions.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  return (
    <>
      {selectedIds.length > 0 && !props.headOnly && (
        <Box
          sx={{
            display: "flex",
            alignItems: { xs: "flex-start", sm: "center" },
            flexDirection: { xs: "column", sm: "row" },
            gap: 1,
            justifyContent: "space-between",
            p: 1.5,
            mb: 2,
            borderRadius: 2,
            bgcolor: paletteTokens.tint.error12,
            border: `1px solid ${paletteTokens.error}`,
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: 600, color: "text.primary" }}>
            {bulkDeleteLabel}
          </Typography>
          <Box sx={{ display: "flex", gap: 1 }}>
            <Button
              size="small"
              variant="outlined"
              onClick={() => setRowSelectionModel([])}
              sx={{ textTransform: "none", color: "text.secondary", borderColor: paletteTokens.divider }}
            >
              {t("clear_selection")}
            </Button>
            <Button
              size="small"
              variant="contained"
              color="error"
              startIcon={isBulkDeleting ? <CircularProgress size={16} color="inherit" /> : <GridDeleteIcon />}
              aria-label={bulkDeleteLabel}
              onClick={() => setConfirmBulkOpen(true)}
              disabled={isBulkDeleting}
              sx={{
                textTransform: "none",
                fontWeight: 600,
                backgroundColor: paletteTokens.error,
                color: paletteTokens.primaryContrastText,
                "&:hover": {
                  backgroundColor: "#86282e",
                },
              }}
            >
              {bulkDeleteLabel}
            </Button>
          </Box>
        </Box>
      )}

      {isMobile || props.headOnly ? (
        props.loading ? <Skeleton variant="rounded" height={92} /> : (
          <>
            <Stack component="ul" spacing={1} sx={{ m: 0, p: 0, listStyle: "none" }}>
              {visibleTransactions.map((item) => {
                const isIncome = item.type === TypeOption.EARNING;
                const checked = selectedIds.includes(item.id);
                return (
                  <Box component="li" key={item.id} sx={{
                    bgcolor: "background.paper", border: "1px solid", borderColor: "divider",
                    borderRadius: 2, p: 1.5,
                  }}>
                    <Stack direction="row" gap={1} justifyContent="space-between">
                      <Typography fontWeight={600} sx={{ overflowWrap: "anywhere" }}>{item.title}</Typography>
                      <Typography fontWeight={600} color={isIncome ? "success.main" : "text.primary"} sx={{ flexShrink: 0 }}>
                        {isIncome ? "+" : "-"}{formatValue(item.value)}
                      </Typography>
                    </Stack>
                    <Stack direction="row" gap={1} justifyContent="space-between" alignItems="center">
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
                          {dayjs(item.date).format(dateFormat)}{item.label?.name ? ` · ${item.label.name}` : ""}
                        </Typography>
                        {item.imported && <Typography component="span" variant="caption" color="text.secondary">
                          {t("transaction_imported")}
                        </Typography>}
                        {item.recurrent && <Typography component="span" variant="caption" color="text.secondary" sx={{ display: "block" }}>
                          {t("recurring_transaction")}
                        </Typography>}
                      </Box>
                      <Stack direction="row" sx={{ flexShrink: 0 }}>
                        {!props.headOnly && (
                          <Checkbox
                            checked={checked}
                            onChange={() => setRowSelectionModel(checked ? selectedIds.filter((id) => id !== item.id) : [...selectedIds, item.id])}
                            inputProps={{ "aria-label": t("select_transaction", { title: item.title }) }}
                          />
                        )}
                        {!props.hideActions && (<>
                          <IconButton aria-label={`${t("edit_transaction")}: ${item.title}`} onClick={() => handleOpenEdit(item.id)}>
                            <EditOutlined fontSize="small" />
                          </IconButton>
                          <IconButton aria-label={`${t("delete_transaction")}: ${item.title}`} onClick={() => deleteMutation.mutate({ transactionId: item.id })}>
                            <GridDeleteIcon fontSize="small" />
                          </IconButton>
                        </>)}
                      </Stack>
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
            {visibleTransactions.length === 0 && <Typography color="text.secondary" sx={{ py: 3 }}>
              {props.emptyMessage ?? localeText.noRowsLabel}
            </Typography>}
          </>
        )
      ) : (
        <DataGrid
        rows={transformData(rows)}
        columns={columns}
        checkboxSelection
        rowSelectionModel={rowSelectionModel}
        onRowSelectionModelChange={(newModel) => setRowSelectionModel(newModel)}
        hideFooter
        autoHeight
        disableRowSelectionOnClick
        paginationModel={{ page: currentPage, pageSize }}
        onPaginationModelChange={({ page, pageSize: nextPageSize }) => { setPageIndex(page); setPageSize(nextPageSize); }}
        pageSizeOptions={[10, 25, 50, 100]}
        loading={props.loading}
        localeText={{ ...localeText, noRowsLabel: props.emptyMessage ?? localeText.noRowsLabel }}
        sx={{
          "& .MuiDataGrid-row:hover": {
            backgroundColor: "rgba(37, 89, 65, 0.03)",
          },
          "& .MuiDataGrid-row.Mui-selected": {
            backgroundColor: "rgba(37, 89, 65, 0.05)",
          },
        }}
      />
      )}

      {!props.headOnly && transactions.length > 0 && (
          <TablePagination component="div" count={transactions.length} page={currentPage}
            rowsPerPage={pageSize} rowsPerPageOptions={[10, 25, 50, 100]}
            onPageChange={(_, page) => setPageIndex(page)}
            onRowsPerPageChange={(event) => { setPageSize(Number(event.target.value)); setPageIndex(0); }}
            labelRowsPerPage={t("transaction_rows_per_page")}
            getItemAriaLabel={(type) => type === "previous" ? t("previous_page") : t("next_page")}
            labelDisplayedRows={({ from, to, count }) => `${from}–${to} / ${count}`}
            sx={{
              "& .MuiTablePagination-toolbar": {
                flexWrap: "wrap",
                justifyContent: "space-between",
                rowGap: 0.5,
                px: 0,
                gap: 0.5,
              },
              "& .MuiTablePagination-spacer": { display: "none" },
              "& .MuiTablePagination-actions": { ml: 0 },
            }}
          />
        )}

      {/* Edit Transaction Dialog */}
      <Dialog
        open={editDialogOpen}
        onClose={() => setEditDialogOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>{t("edit_transaction")}</span>
          <IconButton size="small" onClick={() => setEditDialogOpen(false)} aria-label={t("close")} sx={{ color: "text.secondary" }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent
          sx={{ display: "flex", flexDirection: "column", gap: 2, pt: "16px !important" }}
        >
          <TextField
            label={t("col_name")}
            size="small"
            fullWidth
            value={editItem?.title || ""}
            onChange={(e) =>
              setEditItem((prev) =>
                prev ? { ...prev, title: e.target.value } : null
              )
            }
          />

          <FormControl size="small" fullWidth>
            <InputLabel id="edit-transaction-label-label">{t("col_label")}</InputLabel>
            <Select<number | string>
              labelId="edit-transaction-label-label"
              id="edit-transaction-label-select"
              label={t("col_label")}
              value={
                editItem?.labelId !== "" &&
                editItem?.labelId !== undefined &&
                editItem?.labelId !== null
                  ? Number(editItem.labelId)
                  : ""
              }
              onChange={(e) =>
                setEditItem((prev) =>
                  prev
                    ? {
                        ...prev,
                        labelId: e.target.value === "" ? "" : Number(e.target.value),
                      }
                    : null
                )
              }
            >
              <MenuItem value="">
                <em>{t("uncategorized")}</em>
              </MenuItem>
              {labels?.map((l) => (
                <MenuItem key={l.id} value={Number(l.id)}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Box
                      sx={{
                        width: 12,
                        height: 12,
                        borderRadius: "50%",
                        backgroundColor: l.color,
                      }}
                    />
                    {l.name}
                  </Box>
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {/* Amount and Date in 2-column row matching NewTransactionForm */}
          <Box sx={{ display: "flex", flexDirection: { xs: "column", sm: "row" }, alignItems: "center", gap: 2 }}>
            <TextField
              label={t("col_value")}
              size="small"
              fullWidth
              value={editItem?.value ?? ""}
              onChange={(e) =>
                setEditItem((prev) =>
                  prev ? { ...prev, value: formatCurrency(e.target.value) } : null
                )
              }
              InputProps={{
                endAdornment: <InputAdornment position="end">đ</InputAdornment>,
              }}
            />

            <LocalizationProvider dateAdapter={AdapterDayjs}>
              <DatePicker
                label={t("col_date")}
                value={editItem?.date ? dayjs(editItem.date) : null}
                format={dateFormat}
                onChange={(val) =>
                  setEditItem((prev) =>
                    prev ? { ...prev, date: val ? val.format("YYYY-MM-DD") : "" } : null
                  )
                }
                slotProps={{ textField: { size: "small", fullWidth: true } }}
              />
            </LocalizationProvider>
          </Box>

          {/* Type radio group in dark pill boxes matching NewTransactionForm */}
          <FormControl>
            <FormLabel
              sx={{ mb: 1, "&.Mui-disabled": { color: paletteTokens.textSecondary } }}
              disabled={true}
            >
              {t("col_type")}
            </FormLabel>
            <RadioGroup
              value={editItem?.type || TypeOption.EXPENSE}
              onChange={(e) =>
                setEditItem((prev) =>
                  prev ? { ...prev, type: e.target.value as TypeOption } : null
                )
              }
            >
              {Object.values(TypeOption).map((item, i) => (
                <FormControlLabel
                  key={i}
                  value={item}
                  control={<Radio />}
                  label={typeOptionMask(item, language)}
                  sx={{
                    backgroundColor: "rgba(37, 89, 65, 0.05)",
                    border: `1px solid ${paletteTokens.divider}`,
                    p: 1,
                    m: 0.5,
                    borderRadius: 2,
                  }}
                />
              ))}
            </RadioGroup>
          </FormControl>

          <Button
            fullWidth
            variant="contained"
            onClick={handleSaveEdit}
            disabled={updateMutation.isPending}
            sx={{ height: 42, mt: 1, borderRadius: 2, fontWeight: 600 }}
          >
            {updateMutation.isPending ? (
              <CircularProgress size={20} color="inherit" />
            ) : (
              t("save_changes")
            )}
          </Button>
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog for Bulk Delete */}
      <Dialog
        open={confirmBulkOpen}
        onClose={() => setConfirmBulkOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>{bulkDeleteLabel}</span>
          <IconButton size="small" onClick={() => setConfirmBulkOpen(false)} aria-label={t("close")} sx={{ color: "text.secondary" }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ pt: "16px !important" }}>
          <Typography variant="body2" color="text.secondary" mb={3}>
            {t("confirm_bulk_delete_transactions", { count: selectedIds.length })}
          </Typography>
          <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1.5 }}>
            <Button
              variant="outlined"
              onClick={() => setConfirmBulkOpen(false)}
              disabled={isBulkDeleting}
              sx={{ textTransform: "none" }}
            >
              {t("cancel")}
            </Button>
            <Button
              variant="contained"
              color="error"
              onClick={handleBulkDelete}
              disabled={isBulkDeleting}
              startIcon={isBulkDeleting ? <CircularProgress size={16} color="inherit" /> : <GridDeleteIcon />}
              aria-label={bulkDeleteLabel}
              sx={{
                textTransform: "none",
                fontWeight: 600,
                backgroundColor: paletteTokens.error,
                color: paletteTokens.textPrimary,
              }}
            >
              {bulkDeleteLabel}
            </Button>
          </Box>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default LatestTransactions;
