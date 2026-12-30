import { ApexOptions } from "apexcharts";
import { paletteTokens } from "../theme";
import {
  PieChartRangeOptions,
  PieChartRangeType,
} from "../enums/Enums";

export function formatValue(
  value: number | string | null | undefined,
  _limit?: number
): string {
  if (value === null || value === undefined || value === "") {
    return "0đ";
  }

  const num = typeof value === "string" ? parseFloat(value) : value;
  if (isNaN(num)) {
    return "0đ";
  }

  const sign = num < 0 ? "-" : "";
  const absVal = Math.round(Math.abs(num));
  const formatted = absVal.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");

  return `${sign}${formatted}đ`;
}

export function formatCurrency(
  value: string | number | null | undefined
): string {
  if (value === undefined || value === null) return "";
  const raw = typeof value === "number"
    ? String(value).replace(".", ",")
    : value.toString();
  const commaIdx = raw.indexOf(",");
  const intRaw = (commaIdx >= 0 ? raw.slice(0, commaIdx) : raw).replace(/\D/g, "");
  const decRaw = commaIdx >= 0 ? raw.slice(commaIdx + 1).replace(/\D/g, "").slice(0, 2) : "";
  if (!intRaw && commaIdx < 0) return "";
  const normalizedInt = intRaw ? intRaw.replace(/^0+(?!$)/, "") : "0";
  const formattedInt = normalizedInt.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return commaIdx >= 0 ? `${formattedInt},${decRaw}` : formattedInt;
}

export function parseCurrencyInput(value: string): string {
  if (!value) return "";
  const cleaned = value.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(?:\.\d{0,2})?$/.test(cleaned)) return "";
  return cleaned.endsWith(".") ? cleaned.slice(0, -1) : cleaned;
}

export function getStartDate(range: PieChartRangeType) {
  const today = new Date();

  const startDate = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - range.amount
  );

  return startDate;
}

export function pieRangeOptionMask(
  option: PieChartRangeType,
  lang?: "vi" | "en"
) {
  if (lang === "vi") {
    switch (option) {
      case PieChartRangeOptions.Last30Days:
        return "30 ngày qua";
      case PieChartRangeOptions.Last90Days:
        return "90 ngày qua";
      case PieChartRangeOptions.Last180Days:
        return "180 ngày qua";
    }
  }
  switch (option) {
    case PieChartRangeOptions.Last30Days:
      return "Last 30 days";
    case PieChartRangeOptions.Last90Days:
      return "Last 90 days";
    case PieChartRangeOptions.Last180Days:
      return "Last 180 days";
  }
}

/** ApexCharts renders its scrolling legend without a keyboard focus target. */
export function expenseDonutOptions(amounts: number[], totalLabel: string): Pick<ApexOptions, "plotOptions"> & {
  legendFormatter: (name: string, opts: { seriesIndex: number }) => string;
} {
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  const font = { fontFamily: "Inter" };
  return {
    plotOptions: {
      pie: {
        donut: {
          size: "78%",
          labels: {
            show: true,
            name: { ...font, show: true, fontSize: "12px", color: paletteTokens.textSecondary, offsetY: -4 },
            value: {
              ...font, show: true, fontSize: "14px", fontWeight: 700, color: paletteTokens.textPrimary, offsetY: 4,
              formatter: (value) => formatValue(value),
            },
            total: {
              ...font, show: true, label: totalLabel, fontSize: "12px", color: paletteTokens.textSecondary,
              formatter: () => formatValue(total),
            },
          },
        },
      },
    },
    legendFormatter: (name, { seriesIndex }) =>
      `${name}: ${formatValue(amounts[seriesIndex])} (${Math.round((amounts[seriesIndex] / total) * 100)}%)`,
  };
}

export function focusableChartLegend({ el }: { el: HTMLElement }) {
  for (const legend of el.querySelectorAll<HTMLElement>(".apexcharts-legend")) {
    legend.tabIndex = 0;
  }
}
