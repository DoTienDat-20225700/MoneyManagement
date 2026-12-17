import { useState } from "react";
import { Alert, Box, Button, ButtonGroup, MenuItem, Paper, Skeleton, Stack, TextField, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import { useFinance } from "../../context/FinanceContext";
import { useLanguage } from "../../context/LanguageContext";
import { TypeOption } from "../../enums/Enums";
import { useTransactions } from "../../hooks/api/useTransactions";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";
import type { Transaction } from "../../models/Transaction";
import { paletteTokens } from "../../theme";
import { currentCycle } from "../../utils/cycles";
import { formatValue } from "../../utils/utils";

const ranges = [7, 14, 0] as const;
dayjs.extend(customParseFormat);

export default function CurrentMonthChart() {
  const [range, setRange] = useState<(typeof ranges)[number]>(0);
  const [viewDate, setViewDate] = useState("");
  const { profile, walletId } = useFinance();
  const { t, dateFormat } = useLanguage();
  const { getTransactions } = useTransactions();
  const prefersReducedMotion = usePrefersReducedMotion();
  const today = dayjs().startOf("day");
  const start = range ? today.subtract(range - 1, "day") : currentCycle(profile.monthly_cycle_start_day, today).start;
  const startDate = start.format("YYYY-MM-DD");
  const endDate = today.format("YYYY-MM-DD");

  const query = useQuery({
    queryKey: ["transactions", "dashboard-flow", walletId, startDate, endDate],
    queryFn: () => getTransactions({ startDate: start.toDate(), endDate: today.toDate() }) as Promise<Transaction[]>,
  });

  const daily = new Map<string, { income: number; expense: number }>();
  for (const row of query.data ?? []) {
    const date = dayjs(row.date, ["MM-DD-YYYY", "YYYY-MM-DD"], true).format("YYYY-MM-DD");
    const totals = daily.get(date) ?? { income: 0, expense: 0 };
    const cents = Math.round(Number(row.value) * 100);
    if (row.type === TypeOption.EARNING) totals.income += cents;
    else totals.expense += cents;
    daily.set(date, totals);
  }

  let income = 0;
  let expense = 0;
  const points = Array.from({ length: today.diff(start, "day") + 1 }, (_, index) => {
    const date = start.add(index, "day").format("YYYY-MM-DD");
    const totals = daily.get(date);
    income += totals?.income ?? 0;
    expense += totals?.expense ?? 0;
    return { date, income: income / 100, expense: expense / 100 };
  });

  const selected = points.find(point => point.date === viewDate) ?? points[points.length - 1];
  const options: ApexOptions = {
    chart: { toolbar: { show: false }, animations: { enabled: !prefersReducedMotion } },
    colors: [paletteTokens.income, paletteTokens.chart.neutral],
    stroke: { curve: "straight", width: [3, 2], dashArray: [0, 5] },
    xaxis: { type: "datetime", labels: { datetimeUTC: false, format: "dd/MM" } },
    yaxis: { labels: { formatter: formatValue } },
    tooltip: { theme: "light", x: { format: "dd/MM/yyyy" }, y: { formatter: formatValue } },
    grid: { borderColor: paletteTokens.divider },
    legend: { show: false },
  };

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 }, height: "100%", minWidth: 0 }}>
      <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "flex-start", sm: "center" }} justifyContent="space-between" gap={1}>
        <Typography component="h2" fontWeight={700}>{t("dashboard_cumulative_flow")}</Typography>
        <ButtonGroup size="small" aria-label={t("range")}>
          {ranges.map(value => (
            <Button key={value} aria-pressed={range === value} variant={range === value ? "contained" : "outlined"}
              onClick={() => { setRange(value); setViewDate(""); }}>
              {value ? t("dashboard_range_days", { count: value }) : t("dashboard_current_cycle")}
            </Button>
          ))}
        </ButtonGroup>
      </Stack>
      {query.isPending ? <Skeleton variant="rounded" height={254} sx={{ mt: 2 }} />
        : query.isError ? (
          <Alert severity="error" sx={{ mt: 2 }} action={<Button onClick={() => void query.refetch()}>{t("retry_load")}</Button>}>
            {t("unable_to_load_data")}
          </Alert>
        ) : !query.data?.length ? (
          <Typography color="text.secondary" sx={{ py: 4 }}>{t("transaction_empty")}</Typography>
        ) : (
          <>
            <Box aria-hidden="true" sx={{ mt: 1, minWidth: 0 }}>
              <Chart options={options} type="line" height={245} width="100%" series={[
                { name: t("monthly_earnings"), data: points.map(point => ({ x: dayjs(point.date).valueOf(), y: point.income })) },
                { name: t("monthly_expenses"), data: points.map(point => ({ x: dayjs(point.date).valueOf(), y: point.expense })) },
              ]} />
            </Box>
            <Stack direction="row" flexWrap="wrap" alignItems="center" useFlexGap gap={1.5}>
              <TextField select size="small" label={t("date")} value={selected.date}
                onChange={event => setViewDate(event.target.value)} sx={{ minWidth: 140 }}>
                {points.map(point => (
                  <MenuItem key={point.date} value={point.date}>{dayjs(point.date).format(dateFormat)}</MenuItem>
                ))}
              </TextField>
              <Typography variant="body2" role="status">
                {t("monthly_earnings")} {formatValue(selected.income)} · {t("monthly_expenses")} {formatValue(selected.expense)}
              </Typography>
            </Stack>
          </>
        )}
    </Paper>
  );
}
