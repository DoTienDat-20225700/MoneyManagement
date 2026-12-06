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
import { useEffect, useMemo, useState } from "react";
import Chart from "react-apexcharts";
import {
  BarChartRangeOptions,
  BarChartRangeType,
  getBarChartOptionsById,
} from "../../enums/Enums";
import { useTransactions } from "../../hooks/api/useTransactions";
import { Transaction } from "../../models/Transaction";
import { darkTheme, paletteTokens } from "../../theme";
import { barRangeOptionMask, getStartDate, formatValue } from "../../utils/utils";
import { useLanguage } from "../../context/LanguageContext";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";
import dayjs from "dayjs";

function CurrentMonthChart() {
  const { language, dateFormat, t } = useLanguage();
  const prefersReducedMotion = usePrefersReducedMotion();
  const { getTransactions } = useTransactions();
  const [range, setRange] = useState<BarChartRangeType>(
    BarChartRangeOptions.LastWeek
  );
  const [lineChartData, setLineChartData] = useState<
    { x: string; y: string | number }[]
  >([]);

  const endDate = new Date(new Date()); //TO-DO
  const startDate = useMemo(() => {
    return getStartDate(range);
  }, [range]);

  type PromiseType<T> = T extends Promise<infer U> ? U : T;

  const { data: transactions, isPending, isError } = useQuery({
    queryKey: ["transactions", startDate],
    queryFn: () => getTransactions(0, 1, startDate, endDate),
  }) as { data: PromiseType<Transaction[]> | undefined; isPending: boolean; isError: boolean };

  const state = useMemo(() => {
    return {
      options: {
        chart: {
          toolbar: { show: false },
          id: "bar",
          animations: { enabled: !prefersReducedMotion },
        },
        plotOptions: {
          bar: {
            columnWidth: "70%",
          },
        },
        colors: [darkTheme.palette.primary.main],
        legend: {
          show: false,
        },
        xaxis: {
          type: "numeric",
          labels: {
            style: {
              colors: paletteTokens.textSecondary,
            },
            show: true,
            formatter: function (value: string) {
              return dayjs(value).format("DD/MM");
            },
          },
        },
        yaxis: {
          tickAmount: 5,
          labels: {
            show: true,
            style: {
              colors: paletteTokens.textSecondary,
            },
            formatter: function (val) {
              return formatValue(val);
            },
          },
        },
        grid: {
          show: true,
          borderColor: paletteTokens.divider,
        },
        dataLabels: { enabled: false },
        tooltip: {
          theme: "dark",
          x: {
            formatter(val) {
              return dayjs(String(val)).isValid()
                ? dayjs(String(val)).format(dateFormat)
                : String(val);
            },
          },
          y: {
            formatter(val) {
              return formatValue(val);
            },
          },
        },
      },
      series: [
        {
          name: "",
          data: lineChartData ?? [],
        },
      ],
    } as {
      options: ApexOptions;
      series: ApexOptions["series"];
    };
  }, [lineChartData, language, dateFormat, prefersReducedMotion]);

  useEffect(() => {
    const dataSet = transactions
      ? transactions
          .map((t) => {
            return { x: t.date, y: t.value };
          })
          .sort((a, b) => new Date(a.x).getTime() - new Date(b.x).getTime())
      : [];
    setLineChartData(dataSet);
  }, [transactions, range]);

  return (
    <Box
      border="1px solid"
      borderColor={paletteTokens.divider}
      borderRadius={2}
      padding={3}
      height={380}
      sx={{ backgroundColor: paletteTokens.bgCard }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Typography component="h2" variant="body1" mb={1}>
          {t("daily_expenses")}
        </Typography>
        <FormControl size="small" sx={{ width: "200px" }}>
          <InputLabel id="bar-chart-range-select-label">{t("range")}</InputLabel>
          <Select
            labelId="bar-chart-range-select-label"
            id="bar-chart-range-select"
            value={range.id}
            label={t("range")}
            onChange={(e) =>
              setRange(getBarChartOptionsById(Number(e.target.value)))
            }
          >
            {Object.values(BarChartRangeOptions)
              .filter((key) => isNaN(Number(key)))
              .map((item, index) => {
                return (
                  <MenuItem key={index} value={item.id}>
                    {barRangeOptionMask(item, language)}
                  </MenuItem>
                );
              })}
          </Select>
        </FormControl>
      </Box>

      {isPending ? (
        <Skeleton variant="rounded" height={260} sx={{ mt: 2 }} />
      ) : isError || lineChartData.every((obj) => obj.y === 0) ? (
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
      ) : (
        <Chart
          options={state.options}
          series={state.series}
          type="bar"
          width="100%"
          height="300px"
        />
      )}
    </Box>
  );
}

export default CurrentMonthChart;
