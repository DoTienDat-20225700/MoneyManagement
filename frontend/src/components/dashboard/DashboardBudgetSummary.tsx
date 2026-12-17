import { Alert, Box, Button, Divider, LinearProgress, Paper, Skeleton, Stack, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useFinance } from "../../context/FinanceContext";
import { useLanguage } from "../../context/LanguageContext";
import { useBudgets } from "../../hooks/api/useBudgets";
import { statusColors } from "../../theme";
import { currentCycle } from "../../utils/cycles";
import { formatValue } from "../../utils/utils";

export default function DashboardBudgetSummary() {
  const { t } = useLanguage();
  const { profile } = useFinance();
  const { month, year } = currentCycle(profile.monthly_cycle_start_day);
  const { getBudgets, getBudgetSummary } = useBudgets();
  const budgetsQuery = useQuery({
    queryKey: ["budgets", month, year],
    queryFn: () => getBudgets(month, year),
  });
  const summaryQuery = useQuery({
    queryKey: ["budget_summary", month, year],
    queryFn: () => getBudgetSummary(month, year),
  });
  const budgets = [...(budgetsQuery.data ?? [])].sort((a, b) => b.percentage - a.percentage);
  const summary = summaryQuery.data;

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 }, minWidth: 0 }}>
      <Stack direction="row" useFlexGap flexWrap="wrap" alignItems="center" justifyContent="space-between" gap={0.5} mb={1.5}>
        <Typography component="h2" fontWeight={700}>{t("budget_summary_widget_title")}</Typography>
        <Button component={Link} to="/budgets" size="small">{t("manage_budgets")}</Button>
      </Stack>
      {budgetsQuery.isError || summaryQuery.isError ? (
        <Alert severity="error" action={<Button color="inherit" onClick={() => {
          void budgetsQuery.refetch();
          void summaryQuery.refetch();
        }}>{t("retry_load")}</Button>}>
          {t("unable_to_load_data")}
        </Alert>
      ) : budgetsQuery.isPending || summaryQuery.isPending ? (
        <Skeleton variant="rounded" height={110} />
      ) : (
        <Stack spacing={1.25}>
          {budgets.length === 0 && <Typography variant="body2" color="text.secondary">{t("no_budgets_this_month")}</Typography>}
          {budgets.slice(0, 3).map(budget => {
            const progress = Math.min(100, Math.max(0, budget.percentage));
            const title = budget.label.name;
            return (
              <Box key={budget.id}>
                <Stack direction="row" justifyContent="space-between" flexWrap="wrap" useFlexGap gap={0.5} mb={0.5}>
                  <Typography variant="body2" fontWeight={600} sx={{ overflowWrap: "anywhere" }}>{title}</Typography>
                  <Typography variant="caption" color="text.secondary">{formatValue(budget.spent)} / {formatValue(budget.limit)}</Typography>
                </Stack>
                <LinearProgress variant="determinate" value={progress} aria-label={title}
                  aria-valuetext={`${formatValue(budget.spent)} / ${formatValue(budget.limit)}`}
                  sx={{ "& .MuiLinearProgress-bar": { backgroundColor: statusColors(budget.status).progressColor } }} />
                {budget.status !== "normal" && <Typography variant="caption" sx={{ color: statusColors(budget.status).color }}>
                  {t(budget.status === "exceeded" ? "status_exceeded" : "status_approaching")}
                </Typography>}
              </Box>
            );
          })}
          {summary && <><Divider /><Typography variant="caption" color="text.secondary">
            {t("unbudgeted_spending")} · {formatValue(summary.unbudgeted_spent ?? "0")}
          </Typography></>}
        </Stack>
      )}
    </Paper>
  );
}
