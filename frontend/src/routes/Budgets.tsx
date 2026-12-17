import { useFinance } from '../context/FinanceContext';
import { currentCycle, cycleBounds } from '../utils/cycles';
import { useState, useMemo } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid,
  IconButton,
  InputAdornment,
  InputLabel,
  LinearProgress,
  MenuItem,
  Select,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import CloseIcon from "@mui/icons-material/Close";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import TodayIcon from "@mui/icons-material/Today";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSnackbar } from "notistack";
import { useBudgets } from "../hooks/api/useBudgets";
import { useLabels } from "../hooks/api/useLabels";
import { CategoryBudget } from "../models/CategoryBudget";
import { CustomLabel } from "../models/CustomLabel";
import { useLanguage } from "../context/LanguageContext";
import { formatCurrency, formatValue } from "../utils/utils";
import { paletteTokens, statusColors, BudgetStatus } from "../theme";
import RebalanceSuggestionDialog from "../components/modals/RebalanceSuggestionDialog";

export default function Budgets() {
  const { language, t } = useLanguage();
  const { profile } = useFinance();
  const cycle = currentCycle(profile.monthly_cycle_start_day);
  const queryClient = useQueryClient();
  const [rebalanceTarget, setRebalanceTarget] = useState<CategoryBudget | null>(null);
  const { enqueueSnackbar } = useSnackbar();
  const {
    getBudgets,
    getBudgetSummary,
    createBudget,
    updateBudget,
    deleteBudget,
  } = useBudgets();
  const { getLabels } = useLabels();

  // Selected period state
  const [selectedMonth, setSelectedMonth] = useState<number>(cycle.month);
  const [selectedYear, setSelectedYear] = useState<number>(cycle.year);

  const selectedCycle = cycleBounds(selectedYear, selectedMonth, profile.monthly_cycle_start_day);

  // Category labels for create/edit
  const { data: labels } = useQuery({
    queryKey: ["labels"],
    queryFn: getLabels,
  });

  // Budgets for selected month
  const {
    data: budgets,
    isLoading: isBudgetsLoading,
    isError: isBudgetsError,
    refetch: refetchBudgets,
  } = useQuery({
    queryKey: ["budgets", selectedMonth, selectedYear],
    queryFn: () => getBudgets(selectedMonth, selectedYear),
    staleTime: 0,
    refetchOnMount: "always",
  });

  // Summary statistics for selected month
  const { data: summary } = useQuery({
    queryKey: ["budget_summary", selectedMonth, selectedYear],
    queryFn: () => getBudgetSummary(selectedMonth, selectedYear),
    staleTime: 0,
    refetchOnMount: "always",
  });

  // Form modal states
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<CategoryBudget | null>(null);
  const [selectedLabelId, setSelectedLabelId] = useState<number | "">("");
  const [amountInput, setAmountInput] = useState("");
  const [formError, setFormError] = useState("");

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<CategoryBudget | null>(null);

  // Month navigation helpers
  const handlePrevMonth = () => {
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear((prev) => prev - 1);
    } else {
      setSelectedMonth((prev) => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear((prev) => prev + 1);
    } else {
      setSelectedMonth((prev) => prev + 1);
    }
  };

  const handleCurrentMonth = () => {
    setSelectedMonth(cycle.month);
    setSelectedYear(cycle.year);
  };

  const isCurrentMonth =
    selectedMonth === cycle.month &&
    selectedYear === cycle.year;

  // Labels already budgeted in current month
  const budgetedLabelIds = useMemo(() => {
    return new Set(budgets?.map((b) => b.label.id) ?? []);
  }, [budgets]);

  // Mutations
  const createMutation = useMutation({
    mutationFn: createBudget,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
      queryClient.invalidateQueries({ queryKey: ["budget_summary"] });
      enqueueSnackbar(t("budget_created"), { variant: "success" });
      handleCloseModal();
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || t("err_budget_create");
      enqueueSnackbar(msg, { variant: "error" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: updateBudget,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
      queryClient.invalidateQueries({ queryKey: ["budget_summary"] });
      enqueueSnackbar(t("budget_updated"), { variant: "success" });
      handleCloseModal();
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || t("err_budget_update");
      enqueueSnackbar(msg, { variant: "error" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteBudget,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
      queryClient.invalidateQueries({ queryKey: ["budget_summary"] });
      enqueueSnackbar(t("budget_deleted"), { variant: "success" });
      setDeleteTarget(null);
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || t("err_budget_delete");
      enqueueSnackbar(msg, { variant: "error" });
      setDeleteTarget(null);
    },
  });

  // Modal handlers
  const handleOpenCreate = () => {
    setEditingBudget(null);
    setSelectedLabelId("");
    setAmountInput("");
    setFormError("");
    setModalOpen(true);
  };

  const handleOpenEdit = (budget: CategoryBudget) => {
    setEditingBudget(budget);
    setSelectedLabelId(budget.label.id);
    const rawAmount = Math.round(Number(budget.amount));
    setAmountInput(formatCurrency(rawAmount));
    setFormError("");
    setModalOpen(true);
  };

  const handleCloseModal = () => {
    setModalOpen(false);
    setEditingBudget(null);
    setSelectedLabelId("");
    setAmountInput("");
    setFormError("");
  };

  const handleSave = () => {
    if (!editingBudget && !selectedLabelId) {
      setFormError(t("err_category_req"));
      return;
    }

    const cleanNum = Number(amountInput.replace(/\D/g, ""));
    if (!cleanNum || cleanNum <= 0) {
      setFormError(t("err_amount_positive"));
      return;
    }

    if (editingBudget) {
      updateMutation.mutate({
        id: editingBudget.id,
        data: {
          amount: cleanNum,
          month: selectedMonth,
          year: selectedYear,
        },
      });
    } else {
      if (budgetedLabelIds.has(Number(selectedLabelId))) {
        setFormError(t("budget_already_exists"));
        return;
      }

      createMutation.mutate({
        label: Number(selectedLabelId),
        amount: cleanNum,
        month: selectedMonth,
        year: selectedYear,
      });
    }
  };

  const handleDeleteConfirm = () => {
    if (deleteTarget) {
      deleteMutation.mutate(deleteTarget.id);
    }
  };

  // Status filter & counters
  const [statusFilter, setStatusFilter] = useState<"all" | "normal" | "approaching" | "exceeded">("all");
  const normalBudgets = budgets?.filter((b) => b.status === "normal") ?? [];
  const approachingBudgets = budgets?.filter((b) => b.status === "approaching") ?? [];
  const exceededBudgets = budgets?.filter((b) => b.status === "exceeded") ?? [];

  const filteredBudgets = useMemo(() => {
    if (!budgets) return [];
    if (statusFilter === "all") return budgets;
    return budgets.filter((b) => b.status === statusFilter);
  }, [budgets, statusFilter]);

  // Helper for progress bar color matching app theme
  const getProgressColor = (status: BudgetStatus) => statusColors(status).progressColor;

  return (
    <Box>
      {/* Header matching Home.tsx */}
      <Box
        sx={{
          display: "flex",
          flexDirection: {
            xs: "column",
            md: "row",
          },
          justifyContent: "space-between",
          alignItems: {
            xs: "start",
            md: "center",
          },
        }}
      >
        <Typography component="h1" variant="h4" fontWeight={600}>
          {t("budget_management")}
        </Typography>
        <Box sx={{ marginTop: { xs: 2, md: 0 } }}>
          <Button
            variant="contained"
            size="medium"
            startIcon={<AddIcon />}
            onClick={handleOpenCreate}
          >
            {t("add_budget")}
          </Button>
        </Box>
      </Box>

      {/* Filters Bar matching Reports.tsx and Transactions.tsx */}
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          gap: 1.5,
          alignItems: "center",
          mt: 3,
          mb: 1,
        }}
      >
        <Box display="flex" alignItems="center" gap={1}>
          <IconButton onClick={handlePrevMonth} size="small" aria-label={t("previous_month")} sx={{ color: "text.primary" }}>
            <ChevronLeftIcon />
          </IconButton>
          <FormControl size="small" sx={{ minWidth: 120 }}>
            <Select
              value={selectedMonth}
              inputProps={{ "aria-label": t("select_month") }}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <MenuItem key={m} value={m}>
                  {language === "vi" ? `Tháng ${m}` : `Month ${m}`}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ minWidth: 100 }}>
            <Select
              value={selectedYear}
              inputProps={{ "aria-label": t("year") }}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
            >
              {Array.from(
                new Set([cycle.year - 2, cycle.year - 1, cycle.year, cycle.year + 1, cycle.year + 2, selectedYear])
              )
                .sort((a, b) => a - b)
                .map((y) => (
                  <MenuItem key={y} value={y}>
                    {y}
                  </MenuItem>
                ))}
            </Select>
          </FormControl>

          <IconButton onClick={handleNextMonth} size="small" aria-label={t("next_month")} sx={{ color: "text.primary" }}>
            <ChevronRightIcon />
          </IconButton>
        </Box>

        {!isCurrentMonth && (
          <Button
            size="small"
            variant="outlined"
            startIcon={<TodayIcon fontSize="small" />}
            onClick={handleCurrentMonth}
          >
            {t("current_month")}
          </Button>
        )}
      </Box>

      {/* 1. KPI Cards matching WalletGridRow.tsx and Home.tsx */}
      <Grid mt={1} container spacing={2} alignItems={"stretch"}>
        {/* Total Budget */}
        <Grid item xs={12} sm={4} md={4}>
          <Box
            className="motion-slide-up stagger-1 interactive-card"
            border="1px solid"
            borderColor={paletteTokens.divider}
            borderRadius={2}
            padding={3}
            height={"100%"}
            sx={{ backgroundColor: paletteTokens.bgCard }}
          >
            <Typography component="h2" variant="body1" mb={1}>
              {t("total_budget")}
            </Typography>
            <Box display="flex" alignItems="center" gap={2}>
              <Typography component="span" variant="h5" fontWeight={600}>
                {formatValue(summary?.total_budget ?? 0)}
              </Typography>
            </Box>
            <Typography component="p" variant="caption" color="text.secondary" sx={{ mt: 1 }}>
              {summary?.budget_count ?? 0} {t("categories_budgeted")}
            </Typography>
          </Box>
        </Grid>

        {/* Total Spent */}
        <Grid item xs={12} sm={4} md={4}>
          <Box
            className="motion-slide-up stagger-2 interactive-card"
            border="1px solid"
            borderColor={paletteTokens.divider}
            borderRadius={2}
            padding={3}
            height={"100%"}
            sx={{ backgroundColor: paletteTokens.bgCard }}
          >
            <Typography component="h2" variant="body1" mb={1}>
              {t("total_spent")}
            </Typography>
            <Box display="flex" alignItems="center" gap={2}>
              <Typography
                component="span"
                variant="h5"
                fontWeight={600}
                sx={{ color: "text.primary" }}
              >
                -{formatValue(summary?.total_spent ?? 0)}
              </Typography>
            </Box>
            <Typography component="p" variant="caption" color="text.secondary" sx={{ mt: 1 }}>
              {summary?.overall_percentage ?? 0}% {t("percentage_used")}
            </Typography>
          </Box>
        </Grid>

        {/* Total Remaining */}
        <Grid item xs={12} sm={4} md={4}>
          <Box
            className="motion-slide-up stagger-3 interactive-card"
            border="1px solid"
            borderColor={paletteTokens.divider}
            borderRadius={2}
            padding={3}
            height={"100%"}
            sx={{ backgroundColor: paletteTokens.bgCard }}
          >
            <Typography component="h2" variant="body1" mb={1}>
              {t("total_remaining")}
            </Typography>
            <Box display="flex" alignItems="center" gap={2}>
              <Typography
                component="span"
                variant="h5"
                fontWeight={600}
                sx={{
                  color: Number(summary?.total_remaining || 0) >= 0 ? paletteTokens.success : paletteTokens.error,
                }}
              >
                {formatValue(summary?.total_remaining ?? 0)}
              </Typography>
            </Box>
            <Typography component="p" variant="caption" color="text.secondary" sx={{ mt: 1 }}>
              {language === "vi" ? "Khả dụng trong tháng" : "Available in month"}
            </Typography>
          </Box>
        </Grid>
      </Grid>

      {/* Merged Alert banner (Rule 6: Gộp các banner cảnh báo trùng thành 1 dòng tóm tắt, màu theo mức cao nhất) */}
      {(exceededBudgets.length > 0 || approachingBudgets.length > 0) && (
        <Alert
          severity={exceededBudgets.length > 0 ? "error" : "warning"}
          sx={{ mt: 2 }}
        >
          {exceededBudgets.length > 0 && (
            <span>
              <strong>{exceededBudgets.length} {t("budget_exceeded_alert")}</strong> ({exceededBudgets.map((b) => b.label.name).join(", ")})
            </span>
          )}
          {exceededBudgets.length > 0 && approachingBudgets.length > 0 && " — "}
          {approachingBudgets.length > 0 && (
            <span>
              <strong>{approachingBudgets.length} {t("budget_approaching_alert")}</strong> ({approachingBudgets.map((b) => b.label.name).join(", ")})
            </span>
          )}
        </Alert>
      )}

      <Typography variant="body2" color="text.secondary" mt={2}>{t("cycle_range", { start: selectedCycle.start.format("DD/MM/YYYY"), end: selectedCycle.end.format("DD/MM/YYYY") })}</Typography>
      {/* 2. Category Budgets Section */}
      <Box height={"auto"} mt={3} mb={4}>
        <Typography component="h2" variant="h6" mb={1.5}>
          {language === "vi" ? "Danh sách ngân sách danh mục" : "Category Budgets"}
        </Typography>

        {/* Status Filter line */}
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            gap: 1.5,
            alignItems: "center",
            mb: 2.5,
          }}
        >
          <Button
            size="small"
            variant="outlined"
            onClick={() => setStatusFilter("all")}
            sx={{
              backgroundColor: statusFilter === "all" ? "rgba(37, 89, 65, 0.12)" : "transparent",
              borderColor: statusFilter === "all" ? paletteTokens.divider : "rgba(37, 89, 65, 0.1)",
              color: statusFilter === "all" ? paletteTokens.textPrimary : "text.secondary",
            }}
          >
            {t("all")} ({budgets?.length ?? 0})
          </Button>
          <Button
            size="small"
            variant="outlined"
            onClick={() => setStatusFilter("normal")}
            sx={{
              backgroundColor: statusFilter === "normal" ? "rgba(37, 89, 65, 0.12)" : "transparent",
              borderColor: statusFilter === "normal" ? paletteTokens.divider : "rgba(37, 89, 65, 0.1)",
              color: statusFilter === "normal" ? paletteTokens.textPrimary : "text.secondary",
            }}
          >
            {t("status_normal")} ({normalBudgets.length})
          </Button>
          <Button
            size="small"
            variant="outlined"
            onClick={() => setStatusFilter("approaching")}
            sx={{
              backgroundColor: statusFilter === "approaching" ? "rgba(37, 89, 65, 0.12)" : "transparent",
              borderColor: statusFilter === "approaching" ? paletteTokens.divider : "rgba(37, 89, 65, 0.1)",
              color: statusFilter === "approaching" ? paletteTokens.textPrimary : "text.secondary",
            }}
          >
            {t("status_approaching")} ({approachingBudgets.length})
          </Button>
          <Button
            size="small"
            variant="outlined"
            onClick={() => setStatusFilter("exceeded")}
            sx={{
              backgroundColor: statusFilter === "exceeded" ? "rgba(37, 89, 65, 0.12)" : "transparent",
              borderColor: statusFilter === "exceeded" ? paletteTokens.divider : "rgba(37, 89, 65, 0.1)",
              color: statusFilter === "exceeded" ? paletteTokens.textPrimary : "text.secondary",
            }}
          >
            {t("status_exceeded")} ({exceededBudgets.length})
          </Button>
        </Box>

        {isBudgetsLoading ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
            <CircularProgress color="primary" />
          </Box>
        ) : isBudgetsError ? (
          <Alert
            severity="error"
            action={
              <Button color="inherit" size="small" onClick={() => refetchBudgets()}>
                {language === "vi" ? "Thử lại" : "Retry"}
              </Button>
            }
          >
            {t("unable_to_load_data")}
          </Alert>
        ) : budgets && budgets.length > 0 ? (
          filteredBudgets.length > 0 ? (
            <Grid container spacing={2}>
              {filteredBudgets.map((budget, index) => {
              const spentNum = Number(budget.spent);
              const limitNum = Number(budget.limit);
              const remainingNum = Number(budget.remaining);
              const pct = budget.percentage;
              const progressColor = getProgressColor(budget.status);

              return (
                <Grid item xs={12} sm={6} lg={4} key={budget.id}>
                  <Box
                    className={`motion-slide-up stagger-${(index % 4) + 1} interactive-card`}
                    border="1px solid"
                    borderColor={paletteTokens.divider}
                    borderRadius={2}
                    padding={3}
                    height="100%"
                    display="flex"
                    flexDirection="column"
                    justifyContent="space-between"
                    sx={{ backgroundColor: paletteTokens.bgCard }}
                  >
                    <Box>
                      {/* Header: Label Chip with Dot + Actions (No duplicate status chip) */}
                      <Box
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          mb: 2,
                        }}
                      >
                        <Chip
                          icon={
                            <Box
                              component="span"
                              sx={{
                                width: 8,
                                height: 8,
                                borderRadius: "50%",
                                backgroundColor: budget.label.color || paletteTokens.primary,
                                ml: "6px !important",
                                mr: "-2px !important",
                              }}
                            />
                          }
                          label={budget.label.name}
                          size="small"
                          sx={{
                            backgroundColor: "rgba(37, 89, 65, 0.05)",
                            border: `1px solid ${paletteTokens.divider}`,
                            color: "text.primary",
                            fontWeight: 600,
                          }}
                        />

                        <Box display="flex" alignItems="center" gap={0.5}>
                          <Tooltip title={t("edit_budget")}>
                            <IconButton
                              size="small"
                              onClick={() => handleOpenEdit(budget)}
                              aria-label={`${t("edit_budget")}: ${budget.label.name}`}
                              sx={{ color: paletteTokens.textSecondary, "&:hover": { color: paletteTokens.textPrimary } }}
                            >
                              <EditOutlinedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title={t("delete_budget")}>
                            <IconButton
                              size="small"
                              onClick={() => setDeleteTarget(budget)}
                              aria-label={`${t("delete_budget")}: ${budget.label.name}`}
                              sx={{ color: paletteTokens.textSecondary, "&:hover": { color: paletteTokens.error } }}
                            >
                              <DeleteOutlineIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </Box>
                      </Box>

                      {/* Progress Bar */}
                      <Box sx={{ mb: 2 }}>
                        <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.8 }}>
                          <Typography variant="caption" color="text.secondary">
                            {t("percentage_used")}
                          </Typography>
                          <Typography
                            variant="caption"
                            fontWeight={700}
                            sx={{ color: progressColor }}
                          >
                            {pct.toFixed(1)}%
                          </Typography>
                        </Box>
                        <LinearProgress
                          variant="determinate"
                          value={Math.min(100, Math.max(0, pct))}
                          aria-label={`${t("budget_progress")}: ${budget.label.name}`}
                          aria-valuenow={Math.round(pct)}
                          sx={{
                            height: 8,
                            borderRadius: 4,
                            backgroundColor: "rgba(37, 89, 65, 0.36)",
                            "& .MuiLinearProgress-bar": {
                              backgroundColor: progressColor,
                              borderRadius: 4,
                            },
                          }}
                        />
                      </Box>
                    </Box>

                    {/* Financial Numbers */}
                    <Box>
                      <Grid
                        container
                        spacing={1.5}
                        alignItems="stretch"
                        sx={{ pt: 1.5, borderTop: `1px solid ${paletteTokens.divider}` }}
                      >
                        <Grid item xs={4} sx={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                          <Typography variant="caption" color="text.secondary" display="block">
                            {t("budget_limit")}
                          </Typography>
                          <Typography variant="body2" fontWeight={600}>
                            {formatValue(limitNum)}
                          </Typography>
                        </Grid>

                        <Grid item xs={4} sx={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                          <Typography variant="caption" color="text.secondary" display="block">
                            {t("actual_spent")}
                          </Typography>
                          <Typography
                            variant="body2"
                            fontWeight={600}
                            sx={{ color: "text.primary" }}
                          >
                            {formatValue(spentNum)}
                          </Typography>
                        </Grid>

                        <Grid item xs={4} sx={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                          <Typography variant="caption" color="text.secondary" display="block">
                            {t("remaining_balance")}
                          </Typography>
                          <Typography
                            variant="body2"
                            fontWeight={600}
                            sx={{
                              color:
                                remainingNum > 0 && !budget.is_over_budget
                                  ? paletteTokens.success
                                  : paletteTokens.error,
                            }}
                          >
                            {formatValue(remainingNum)}
                          </Typography>
                        </Grid>
                      </Grid>

                      {/* Exceeded footnote indicator */}
                      {budget.is_over_budget && (
                        <Box
                          sx={{
                            mt: 1.5,
                            p: 0.8,
                            px: 1.2,
                            borderRadius: 1,
                            backgroundColor: paletteTokens.tint.error12,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 0.8,
                          }}
                        >
                          <Box sx={{ display: "flex", alignItems: "center", gap: 0.8 }}>
                            <ArrowUpwardIcon sx={{ fontSize: 14, color: paletteTokens.error }} />
                            <Typography variant="caption" sx={{ color: paletteTokens.error, fontWeight: 600 }}>
                              {language === "vi"
                                ? `Vượt ${formatValue(spentNum - limitNum)}`
                                : `Exceeded by ${formatValue(spentNum - limitNum)}`}
                            </Typography>
                          </Box>

                          <Button
                            size="small"
                            variant="outlined"
                            onClick={() => setRebalanceTarget(budget)}
                            sx={{
                              py: 0.2,
                              px: 1,
                              fontSize: "11px",
                              lineHeight: 1.4,
                              textTransform: "none",
                              fontWeight: 600,
                              borderColor: paletteTokens.warning,
                              color: paletteTokens.warning,
                              "&:hover": {
                                borderColor: paletteTokens.warning,
                                backgroundColor: paletteTokens.tint.warning12,
                              },
                            }}
                          >
                            {t("rebalance_btn")}
                          </Button>
                        </Box>
                      )}
                    </Box>
                  </Box>
                </Grid>
              );
            })}
          </Grid>
        ) : (
          <Box
            sx={{
              py: 6,
              px: 3,
              textAlign: "center",
              borderRadius: 2,
              backgroundColor: paletteTokens.bgCard,
              border: `1px dashed ${paletteTokens.divider}`,
            }}
          >
            <Typography variant="body2" color="text.secondary">
              {language === "vi"
                ? "Không có ngân sách nào ở trạng thái này."
                : "No budgets found for this status."}
            </Typography>
          </Box>
        )
      ) : (
          /* Empty State */
          <Box
            sx={{
              py: 8,
              px: 3,
              textAlign: "center",
              borderRadius: 2,
              backgroundColor: paletteTokens.bgCard,
              border: `1px dashed ${paletteTokens.divider}`,
            }}
          >
            <AccountBalanceWalletOutlinedIcon
              sx={{ fontSize: 48, color: "text.secondary", opacity: 0.5, mb: 1.5 }}
            />
            <Typography component="h3" variant="h6" fontWeight={600} mb={1}>
              {t("no_budgets_found")}
            </Typography>
            <Typography variant="body2" color="text.secondary" maxWidth={480} mx="auto" mb={2}>
              {t("create_first_budget")}
            </Typography>
            <Button
              variant="contained"
              size="medium"
              startIcon={<AddIcon />}
              onClick={handleOpenCreate}
            >
              {t("add_budget")}
            </Button>
          </Box>
        )}
      </Box>

      {/* Create / Edit Budget Dialog */}
      <Dialog
        open={modalOpen}
        onClose={handleCloseModal}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>{editingBudget ? t("edit_budget") : t("add_budget")}</span>
          <IconButton size="small" onClick={handleCloseModal} aria-label={t("close")} sx={{ color: "text.secondary" }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: "16px !important" }}>
          {formError && (
            <Alert severity="error" sx={{ borderRadius: 1.5 }}>
              {formError}
            </Alert>
          )}

          {/* Month Indicator info styled in a dark pill */}
          <Box
            sx={{
              backgroundColor: "rgba(37, 89, 65, 0.06)",
              p: 1.5,
              borderRadius: 2,
              border: `1px solid ${paletteTokens.divider}`,
            }}
          >
            <Typography variant="body2" color="text.secondary">
              {language === "vi"
                ? `Áp dụng cho kỳ: Tháng ${selectedMonth}/${selectedYear}`
                : `Period: Month ${selectedMonth}/${selectedYear}`}
            </Typography>
          </Box>

          {/* Category Selector */}
          <FormControl fullWidth size="small" disabled={!!editingBudget}>
            <InputLabel id="budget-category-label">{t("label")}</InputLabel>
            <Select
              labelId="budget-category-label"
              value={selectedLabelId}
              label={t("label")}
              onChange={(e) => {
                setSelectedLabelId(e.target.value as number);
                setFormError("");
              }}
            >
              {labels?.map((label: CustomLabel) => {
                const isAlreadyBudgeted =
                  !editingBudget && budgetedLabelIds.has(label.id);

                return (
                  <MenuItem
                    key={label.id}
                    value={label.id}
                    disabled={isAlreadyBudgeted}
                  >
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                      <Box
                        sx={{
                          width: 12,
                          height: 12,
                          borderRadius: "50%",
                          backgroundColor: label.color || paletteTokens.primary,
                        }}
                      />
                      <span>{label.name}</span>
                      {isAlreadyBudgeted && (
                        <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                          ({language === "vi" ? "Đã có ngân sách" : "Already budgeted"})
                        </Typography>
                      )}
                    </Box>
                  </MenuItem>
                );
              })}
            </Select>
          </FormControl>

          {/* Budget Limit Amount */}
          <TextField
            fullWidth
            size="small"
            label={t("budget_limit")}
            value={amountInput}
            onChange={(e) => {
              const formatted = formatCurrency(e.target.value);
              setAmountInput(formatted);
              setFormError("");
            }}
            placeholder="0"
            InputProps={{
              endAdornment: <InputAdornment position="end">đ</InputAdornment>,
            }}
          />

          <Button
            fullWidth
            variant="contained"
            onClick={handleSave}
            disabled={createMutation.isPending || updateMutation.isPending}
            sx={{ height: 42, mt: 1, borderRadius: 2, fontWeight: 600 }}
          >
            {createMutation.isPending || updateMutation.isPending ? (
              <CircularProgress size={20} color="inherit" />
            ) : editingBudget ? (
              t("save")
            ) : (
              t("add")
            )}
          </Button>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>{t("delete_budget")}</span>
          <IconButton size="small" onClick={() => setDeleteTarget(null)} aria-label={t("close")} sx={{ color: "text.secondary" }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2.5, pt: "16px !important" }}>
          <Typography variant="body2" color="text.secondary">
            {t("confirm_delete_budget")} (<strong>{deleteTarget?.label.name}</strong> -{" "}
            {language === "vi"
              ? `Tháng ${deleteTarget?.month}/${deleteTarget?.year}`
              : `Month ${deleteTarget?.month}/${deleteTarget?.year}`}
            )
          </Typography>

          <Button
            fullWidth
            variant="contained"
            color="error"
            onClick={handleDeleteConfirm}
            disabled={deleteMutation.isPending}
            sx={{ height: 42, borderRadius: 2, fontWeight: 600 }}
          >
            {deleteMutation.isPending ? (
              <CircularProgress size={20} color="inherit" />
            ) : (
              t("delete_budget_action")
            )}
          </Button>
        </DialogContent>
      </Dialog>

      {rebalanceTarget && (
        <RebalanceSuggestionDialog
          open={!!rebalanceTarget}
          onClose={() => setRebalanceTarget(null)}
          targetLabelId={rebalanceTarget.label.id}
          targetLabelName={rebalanceTarget.label.name}
          deficitAmount={Math.max(
            0,
            Number(rebalanceTarget.spent) - Number(rebalanceTarget.limit)
          )}
          month={selectedMonth}
          year={selectedYear}
          onSuccess={() => {
            setRebalanceTarget(null);
            refetchBudgets();
          }}
        />
      )}
    </Box>
  );
}
