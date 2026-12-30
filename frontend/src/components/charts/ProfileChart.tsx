import { expenseDonutOptions, focusableChartLegend } from "../../utils/utils";
import {
  Box,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Skeleton,
  Typography,
} from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { ApexOptions } from "apexcharts";
import { useMemo, useState } from "react";
import Chart from "react-apexcharts";
import {
  PieChartRangeOptions,
  PieChartRangeType,
  getPieChartOptionById,
} from "../../enums/Enums";
import { useTransactions } from "../../hooks/api/useTransactions";
import { AggregatedExpense } from "../../models/Transaction";
import { paletteTokens } from "../../theme";
import { getStartDate, pieRangeOptionMask, formatValue } from "../../utils/utils";
import { useLanguage } from "../../context/LanguageContext";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";

function ProfileChart() {
  const { language, t } = useLanguage();
  const prefersReducedMotion = usePrefersReducedMotion();
  const { getTransactions } = useTransactions();

  const [range, setRange] = useState<PieChartRangeType>(
    PieChartRangeOptions.Last30Days
  );

  const endDate = new Date();
  const startDate = useMemo(() => {
    return getStartDate(range);
  }, [range]);

  type PromiseType<T> = T extends Promise<infer U> ? U : T;

  const { data: transactions, isPending, isError } = useQuery({
    queryKey: ["transactions", startDate],
    queryFn: () => getTransactions(0, 2, startDate, endDate),
  }) as { data: PromiseType<AggregatedExpense[]> | undefined; isPending: boolean; isError: boolean };

  const processedData = useMemo(() => {
    if (!transactions || transactions.length === 0) {
      return { labels: [], amounts: [], colors: [] };
    }
    // Sort descending by value (per Rule 9)
    const sorted = [...transactions].sort((a, b) => Number(b.value) - Number(a.value));

    const top5 = sorted.slice(0, 5);
    const rest = sorted.slice(5);

    const finalLabels: string[] = top5.map((obj: AggregatedExpense) =>
      obj.label_name === "Chưa phân loại" ? t("uncategorized") : obj.label_name
    );
    const finalAmounts: number[] = top5.map((obj: AggregatedExpense) => Number(obj.value));
    const finalColors: string[] = top5.map((_, i) => paletteTokens.chart.colors[i]);

    if (rest.length > 0) {
      const restSum = rest.reduce((sum, item) => sum + Number(item.value), 0);
      if (restSum > 0) {
        finalLabels.push(language === "vi" ? "Khác" : "Other");
        finalAmounts.push(restSum);
        finalColors.push(paletteTokens.chart.neutral);
      }
    }

    return {
      labels: finalLabels,
      amounts: finalAmounts,
      colors: finalColors,
    };
  }, [transactions, t, language]);

  const state = useMemo<{
    series: ApexAxisChartSeries | ApexNonAxisChartSeries;
    options: ApexOptions;
  }>(() => {
    const { plotOptions, legendFormatter } = expenseDonutOptions(processedData.amounts, t("total_spent"));
    return {
      series: processedData.amounts,
      options: {
        plotOptions,
        labels: processedData.labels,
        colors: processedData.colors,
        chart: {
          id: "pie",
          toolbar: { show: false },
          animations: { enabled: !prefersReducedMotion },
          events: { mounted: focusableChartLegend, updated: focusableChartLegend },
        },
        dataLabels: {
          enabled: false,
        },
        legend: {
          show: true,
          formatter: legendFormatter,
          position: "bottom",
          horizontalAlign: "left",
          fontSize: "12px",
          itemMargin: { horizontal: 8, vertical: 3 },
          labels: {
            colors: paletteTokens.textSecondary,
          },
        } as ApexLegend,
        yaxis: {
          labels: {
            formatter: function (val) {
              return formatValue(val);
            },
          },
        },
        tooltip: {
          theme: "light",
          y: {
            formatter: function (val) {
              return formatValue(val);
            },
          },
        },
        stroke: {
          show: false,
        },
      },
    };
  }, [processedData, prefersReducedMotion, t]);

  return (
    <Box
      border="1px solid"
      borderColor={paletteTokens.divider}
      borderRadius={2}
      padding={3}
      minHeight={380}
      sx={{ backgroundColor: paletteTokens.bgCard }}
    >
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
          mb: 1,
        }}
      >
        <Typography component="h2" variant="body1">
          {t("expenses_distribution")}
        </Typography>
        <FormControl size="small" sx={{ minWidth: 165, width: { xs: "100%", sm: 185 } }}>
          <InputLabel id="pie-chart-range-select-label">{t("range")}</InputLabel>
          <Select
            labelId="pie-chart-range-select-label"
            id="pie-chart-range-select"
            value={range.id}
            label={t("range")}
            onChange={(e) =>
              setRange(getPieChartOptionById(Number(e.target.value)))
            }
          >
            {Object.values(PieChartRangeOptions).map((item, index) => {
              return (
                <MenuItem key={index} value={item.id}>
                  {pieRangeOptionMask(item, language)}
                </MenuItem>
              );
            })}
          </Select>
        </FormControl>
      </Box>
      {isPending ? (
        <Skeleton variant="rounded" height={260} sx={{ mt: 2 }} />
      ) : processedData.amounts.length > 0 && !isError ? (
        <Chart
          options={state.options}
          series={state.series}
          type="donut"
          width="100%"
          height="420px"
        />
      ) : (
        <Typography
          component="p"
          variant="body1"
          sx={{
            display: "flex",
            justifyContent: "center",
            mt: 14,
            textAlign: "center",
          }}
        >
          {t(isError ? "unable_to_load_data" : "expense_chart_empty")}
        </Typography>
      )}
    </Box>
  );
}

export default ProfileChart;
