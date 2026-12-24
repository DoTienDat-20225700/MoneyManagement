import { Link } from "react-router-dom";
import { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  ButtonGroup,
  Chip,
  CircularProgress,
  Grid,
  IconButton,
  InputAdornment,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import TipsAndUpdatesOutlinedIcon from "@mui/icons-material/TipsAndUpdatesOutlined";
import EventNoteOutlinedIcon from "@mui/icons-material/EventNoteOutlined";
import ShieldOutlinedIcon from "@mui/icons-material/ShieldOutlined";
import RefreshIcon from "@mui/icons-material/Refresh";
import DownloadOutlinedIcon from "@mui/icons-material/DownloadOutlined";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { isAxiosError } from "axios";
import Chart from "react-apexcharts";
import { ApexOptions } from "apexcharts";
import dayjs from "dayjs";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { useForecast } from "../../hooks/api/useForecast";
import { useSnackbar } from 'notistack';
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";
import { useLanguage } from "../../context/LanguageContext";
import { formatCurrency, formatValue, parseCurrencyInput } from "../../utils/utils";
import { paletteTokens } from "../../theme";
import {
  DailyTimelinePoint,
  FixedEventItem,
  RecommendationItem,
} from "../../models/CashFlowForecast";

interface FlattenedFixedEvent {
  id: string;
  date: string;
  title: string;
  amount: number;
  source: FixedEventItem["source"];
  balanceAfter: number;
}

export default function CashFlowForecast() {
  const { language, dateFormat, t } = useLanguage();
  const { getCashFlowForecast, downloadHistory } = useForecast();
  const { enqueueSnackbar } = useSnackbar();
  const prefersReducedMotion = usePrefersReducedMotion();

  // Control state
  const [days, setDays] = useState<30 | 60 | 90>(30);
  const [viewRange, setViewRange] = useState<number>(30);
  const [bufferInput, setBufferInput] = useState<string>("0");
  const [safetyBuffer, setSafetyBuffer] = useState<number>(0);
  const [bufferError, setBufferError] = useState<string>("");
  const [showConfidenceBands, setShowConfidenceBands] = useState<boolean>(true);
  const [isExporting, setIsExporting] = useState(false);

  async function handleHistoryExport() {
    if (isExporting) return;
    setIsExporting(true);
    try {
      await downloadHistory(language);
      enqueueSnackbar(t("forecast_history_excel_success"), { variant: "success" });
    } catch (error) {
      const empty = isAxiosError(error) && error.response?.status === 400;
      enqueueSnackbar(t(empty ? "forecast_history_empty" : "forecast_history_excel_error"), { variant: empty ? "info" : "error" });
    } finally {
      setIsExporting(false);
    }
  }

  const handleBufferChange = (val: string) => {
    if (!val || val.trim() === "") {
      setBufferInput("");
      setSafetyBuffer(0);
      setBufferError("");
      return;
    }
    const formatted = formatCurrency(val);
    setBufferInput(formatted);
    const parsed = parseCurrencyInput(formatted);
    if (parsed === "") {
      setSafetyBuffer(0);
      setBufferError("");
      return;
    }
    const num = Number(parsed);
    if (isNaN(num) || num < 0) {
      setBufferError(t("safety_buffer_invalid"));
    } else {
      setBufferError("");
      setSafetyBuffer(num);
    }
  };

  const handleDaysChange = (newDays: 30 | 60 | 90) => {
    const oldDays = days;
    setDays(newDays);
    if (viewRange === oldDays) {
      setViewRange(newDays);
    }
  };

  const getSourceLabel = (src: string): string => {
    if (src === "RECURRING") return t("source_recurring");
    if (src === "DEBT") return t("source_debt");
    if (src === "INSTALLMENT") return t("source_installment");
    if (src === "CREDIT_CARD") return t("source_credit_card");
    return src;
  };

  const viewRangeOptions = useMemo(() => {
    const list: { label: string; value: number }[] = [
      { label: language === "vi" ? "7 ngày" : "7d", value: 7 },
      { label: language === "vi" ? "14 ngày" : "14d", value: 14 },
      { label: language === "vi" ? "30 ngày" : "30d", value: 30 },
    ];
    if (days > 30) {
      list.push({
        label: language === "vi" ? `Toàn bộ (${days}d)` : `All (${days}d)`,
        value: days,
      });
    }
    return list;
  }, [days, language]);

  // Fetch forecast data
  const {
    data: forecast,
    isLoading,
    isError,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["cashflow_forecast", days, safetyBuffer],
    queryFn: () => getCashFlowForecast({ days, safety_buffer: safetyBuffer }),
    placeholderData: keepPreviousData,
  });

  // Extract flat list of upcoming fixed events from daily timeline
  const upcomingEvents: FlattenedFixedEvent[] = useMemo(() => {
    if (!forecast?.daily_timeline) return [];
    const list: FlattenedFixedEvent[] = [];
    forecast.daily_timeline.forEach((pt: DailyTimelinePoint, dayIdx: number) => {
      pt.fixed_events.forEach((ev: FixedEventItem, evIdx: number) => {
        list.push({
          id: `${pt.date}-${ev.source}-${ev.title}-${dayIdx}-${evIdx}`,
          date: pt.date,
          title: ev.title,
          amount: Number(ev.amount),
          source: ev.source,
          balanceAfter: Number(pt.balance),
        });
      });
    });
    return list;
  }, [forecast?.daily_timeline]);

  // Active slice of timeline for display and chart
  const activeTimeline = useMemo(() => {
    if (!forecast?.daily_timeline || forecast.daily_timeline.length === 0) return [];
    const count = Math.min(viewRange, forecast.daily_timeline.length);
    return forecast.daily_timeline.slice(0, count);
  }, [forecast?.daily_timeline, viewRange]);

  // ApexCharts Configuration
  const chartConfig = useMemo<{ series: ApexAxisChartSeries; options: ApexOptions }>(() => {
    if (!forecast?.daily_timeline || forecast.daily_timeline.length === 0) {
      return { series: [], options: {} };
    }

    const fullTimeline = forecast.daily_timeline;
    const effectiveRange = Math.min(viewRange, fullTimeline.length);
    const timeline = fullTimeline.slice(0, effectiveRange);
    const categories = timeline.map((pt) => dayjs(pt.date).format("DD/MM"));
    const balanceData = timeline.map((pt) => Number(pt.balance));
    const lower95Data = timeline.map((pt) => Number(pt.lower_95 ?? pt.balance));
    const upper95Data = timeline.map((pt) => Number(pt.upper_95 ?? pt.balance));
    const allPlottedY = showConfidenceBands
      ? [...balanceData, ...lower95Data, ...upper95Data]
      : balanceData;
    const minY = Math.min(...allPlottedY, 0);
    const escapeHtml = (raw: string) =>
      raw
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

    // Y-axis annotations for negative danger zone, zero line, and safety buffer
    const yaxisAnnotations: any[] = [];
    if (minY < 0) {
      yaxisAnnotations.push({
        y: 0,
        y2: minY * 1.15,
        fillColor: paletteTokens.error,
        opacity: 0.07,
        borderColor: "transparent",
      });
    }
    yaxisAnnotations.push({
      y: 0,
      borderColor: paletteTokens.error,
      strokeDashArray: 4,
      label: {
        position: "right",
        textAnchor: "end",
        offsetX: -8,
        offsetY: 16,
        borderColor: paletteTokens.error,
        style: {
          color: paletteTokens.primaryContrastText,
          background: paletteTokens.error,
          fontSize: "11px",
          fontFamily: "Inter",
          fontWeight: 600,
          padding: { left: 6, right: 6, top: 2, bottom: 2 },
        },
        text: language === "vi" ? "0đ (Cạn quỹ)" : "0 VND (Danger)",
      },
    });

    if (safetyBuffer > 0) {
      yaxisAnnotations.push({
        y: safetyBuffer,
        borderColor: paletteTokens.warning,
        strokeDashArray: 4,
        label: {
          position: "right",
          textAnchor: "end",
          offsetX: -8,
          offsetY: -6,
          borderColor: paletteTokens.warning,
          style: {
            color: paletteTokens.primaryContrastText,
            background: paletteTokens.warning,
            fontSize: "11px",
            fontFamily: "Inter",
            fontWeight: 600,
            padding: { left: 6, right: 6, top: 2, bottom: 2 },
          },
          text: `${t("safety_buffer")} (${formatValue(safetyBuffer)})`,
        },
      });
    }

    // Point annotations: clean markers only, NO text badges to eliminate overlap clutter
    const pointAnnotations: any[] = [];
    const lowestDate = forecast.lowest_balance_date;

    timeline.forEach((pt, idx) => {
      const hasEvents = pt.fixed_events && pt.fixed_events.length > 0;
      const isLowest = pt.date === lowestDate;

      if (!hasEvents && !isLowest) return;

      if (hasEvents) {
        const totalFixed = pt.fixed_events.reduce((acc, e) => acc + Number(e.amount), 0);
        const isIncome = totalFixed >= 0;
        const markerColor = isLowest
          ? paletteTokens.warning
          : isIncome
          ? paletteTokens.income
          : paletteTokens.expense;

        pointAnnotations.push({
          x: categories[idx],
          y: Number(pt.balance),
          marker: {
            size: isLowest ? 7 : 5,
            fillColor: markerColor,
            strokeColor: "#ffffff",
            strokeWidth: 2,
            shape: "circle",
            radius: 2,
          },
        });
      } else if (isLowest) {
        pointAnnotations.push({
          x: categories[idx],
          y: Number(pt.balance),
          marker: {
            size: 6,
            fillColor: paletteTokens.warning,
            strokeColor: "#ffffff",
            strokeWidth: 2,
            shape: "circle",
            radius: 2,
          },
        });
      }
    });

    const series: ApexAxisChartSeries = [];
    let colors: string[] = [];
    let strokeWidths: number[] = [];
    let strokeDashes: number[] = [];
    let fillTypes: string[] = [];
    let fillOpacities: number[] = [];

    if (showConfidenceBands) {
      series.push({
        name: language === "vi" ? "Dải tin cậy 95%" : "95% Confidence Band",
        type: "rangeArea",
        data: timeline.map((_, i) => ({
          x: categories[i],
          y: [lower95Data[i], upper95Data[i]],
        })),
      });
      series.push({
        name: t("chart_balance_series"),
        type: "line",
        data: timeline.map((_, i) => ({
          x: categories[i],
          y: balanceData[i],
        })),
      });
      colors = [paletteTokens.chart.colors[2], paletteTokens.textPrimary];
      strokeWidths = [1, 2.5];
      strokeDashes = [3, 0];
      fillTypes = ["solid", "solid"];
      fillOpacities = [0.16, 1];
    } else {
      series.push({
        name: t("chart_balance_series"),
        type: "area",
        data: timeline.map((_, i) => ({
          x: categories[i],
          y: balanceData[i],
        })),
      });
      colors = [paletteTokens.textPrimary];
      strokeWidths = [2.5];
      strokeDashes = [0];
      fillTypes = ["gradient"];
      fillOpacities = [0.22];
    }

    const options: ApexOptions = {
      theme: {
        mode: "light",
      },
      chart: {
        id: "cashflow-forecast-line",
        type: showConfidenceBands ? "rangeArea" : "area",
        toolbar: {
          show: false,
        },
        zoom: {
          enabled: false,
        },
        animations: { enabled: !prefersReducedMotion, speed: 400 },
        background: "transparent",
      },
      colors,
      stroke: {
        curve: "smooth",
        width: strokeWidths,
        dashArray: strokeDashes,
      },
      fill: {
        type: fillTypes,
        opacity: fillOpacities,
        gradient: {
          shadeIntensity: 1,
          opacityFrom: 0.24,
          opacityTo: 0.02,
          stops: [0, 90, 100],
        },
      },
      markers: {
        size: 0,
        hover: {
          size: 6,
          sizeOffset: 2,
        },
      },
      dataLabels: { enabled: false },
      legend: {
        show: true,
        position: "bottom",
        horizontalAlign: "center",
        fontSize: "12px",
        fontFamily: "Inter",
      },
      xaxis: {
        categories,
        tickAmount: timeline.length <= 14 ? undefined : 8,
        labels: {
          style: { colors: paletteTokens.textSecondary, fontSize: "11px", fontFamily: "Inter" },
          rotate: 0,
          rotateAlways: false,
          hideOverlappingLabels: true,
        },
        axisBorder: { show: true, color: paletteTokens.divider },
        axisTicks: { show: false },
        crosshairs: {
          show: true,
          stroke: { color: paletteTokens.divider, width: 1, dashArray: 3 },
        },
        tooltip: { enabled: false },
      },
      yaxis: {
        tickAmount: 5,
        labels: {
          style: { colors: paletteTokens.textSecondary, fontFamily: "Inter" },
          formatter: (val: number) => formatValue(val),
        },
      },
      grid: {
        show: true,
        borderColor: paletteTokens.divider,
        strokeDashArray: 3,
        xaxis: { lines: { show: false } },
      },
      tooltip: {
        enabled: true,
        theme: "light",
        shared: true,
        intersect: false,
        fixed: { enabled: false },
        custom: function ({ dataPointIndex, seriesIndex }) {
          const idx = typeof dataPointIndex === "number" && dataPointIndex >= 0 ? dataPointIndex : -1;
          if (idx < 0 || seriesIndex === -1) return "";
          const pt = timeline[idx];
          if (!pt) return "";
          const bal = Number(pt.balance);
          const dateStr = dayjs(pt.date).format(dateFormat);
          const isLowest = pt.date === forecast.lowest_balance_date;
          const isNegative = bal < 0;
          const isBelowBuffer = safetyBuffer > 0 && bal < safetyBuffer;
          const balColor = isNegative
            ? paletteTokens.error
            : isBelowBuffer
            ? paletteTokens.warning
            : paletteTokens.income;

          const lower95 = pt.lower_95 ? Number(pt.lower_95) : bal;
          const upper95 = pt.upper_95 ? Number(pt.upper_95) : bal;
          const ciHtml = showConfidenceBands ? `
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; font-size: 11px; color: ${paletteTokens.textSecondary}; margin-top: 6px; padding-top: 6px; border-top: 1px dashed ${paletteTokens.divider};">
              <span>${language === "vi" ? "Khoảng tin cậy 95%:" : "95% Confidence:"}</span>
              <span style="font-weight: 600; color: ${paletteTokens.chart.colors[2]}; font-family: monospace; white-space: nowrap;">${formatValue(lower95)} ~ ${formatValue(upper95)}</span>
            </div>
          ` : "";

          let eventsHtml = "";
          if (pt.fixed_events && pt.fixed_events.length > 0) {
            eventsHtml = `
              <div style="margin-top: 10px; padding-top: 8px; border-top: 1px solid ${paletteTokens.divider};">
                <div style="font-size: 11px; font-weight: 600; color: ${paletteTokens.textSecondary}; margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.5px;">
                  ${t("upcoming_events_title")} (${pt.fixed_events.length})
                </div>
                <div style="display: flex; flex-direction: column; gap: 6px;">
                  ${pt.fixed_events
                    .map((e) => {
                      const amt = Number(e.amount);
                      const isInc = amt >= 0;
                      const amtColor = isInc ? paletteTokens.income : paletteTokens.expense;
                      const sign = isInc ? "+" : "";
                      const sourceName = getSourceLabel(e.source);
                      return `
                        <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 11px;">
                          <div style="display: flex; align-items: center; gap: 6px; overflow: hidden;">
                            <span style="display: inline-block; padding: 1px 5px; border-radius: 3px; font-size: 9px; font-weight: 600; background: rgba(37, 89, 65, 0.06); color: ${paletteTokens.textSecondary}; border: 1px solid ${paletteTokens.divider}; flex-shrink: 0;">
                              ${escapeHtml(sourceName)}
                            </span>
                            <span style="color: ${paletteTokens.textPrimary}; text-overflow: ellipsis; overflow: hidden; white-space: nowrap; max-width: 170px;">
                              ${escapeHtml(e.title)}
                            </span>
                          </div>
                          <strong style="color: ${amtColor}; flex-shrink: 0; font-family: monospace;">
                            ${sign}${formatValue(amt)}
                          </strong>
                        </div>
                      `;
                    })
                    .join("")}
                </div>
              </div>
            `;
          }

          return `
            <div style="padding: 12px 14px; background: ${paletteTokens.bgCard}; border: 1px solid ${paletteTokens.divider}; border-radius: 8px; box-shadow: 0 12px 28px rgba(34, 42, 37, 0.14); font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; min-width: 220px; max-width: 320px;">
              <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 4px;">
                <span style="font-size: 11px; color: ${paletteTokens.textSecondary}; font-weight: 500;">${dateStr}</span>
                ${
                  isLowest
                    ? `<span style="font-size: 10px; padding: 1px 6px; border-radius: 4px; background: ${paletteTokens.tint.warning12}; color: ${paletteTokens.warning}; border: 1px solid ${paletteTokens.warning}; font-weight: 600;">${
                        language === "vi" ? "Đáy kỳ" : "Lowest"
                      }</span>`
                    : ""
                }
              </div>
              <div style="font-size: 11px; color: ${paletteTokens.textSecondary}; margin-top: 2px;">${t("balance")}</div>
              <div style="font-size: 16px; font-weight: 700; color: ${balColor}; letter-spacing: -0.3px;">
                ${formatValue(bal)}
              </div>
              ${ciHtml}
              ${eventsHtml}
            </div>
          `;
        },
      },
      annotations: {
        yaxis: yaxisAnnotations,
        points: pointAnnotations,
      },
    };

    return {
      series,
      options,
    };
  }, [forecast?.daily_timeline, forecast?.lowest_balance_date, viewRange, safetyBuffer, showConfidenceBands, language, dateFormat, t, prefersReducedMotion]);

  // Translate Recommendation item
  const renderRecommendationText = (rec: RecommendationItem): string => {
    switch (rec.code) {
      case "ALL_CLEAR":
        return t("rec_all_clear");
      case "SHORTFALL_RISK": {
        const dStr = rec.params?.date ? dayjs(rec.params.date).format(dateFormat) : "-";
        const shortfallStr = formatValue(Number(rec.params?.shortfall || 0));
        return t("rec_shortfall_risk")
          .replace("{date}", dStr)
          .replace("{event_title}", rec.params?.event_title || "")
          .replace("{shortfall}", shortfallStr);
      }
      case "REDUCE_DAILY_SPENDING": {
        const cutStr = formatValue(Number(rec.params?.daily_cut || 0));
        return t("rec_reduce_daily")
          .replace("{days_until}", String(rec.params?.days_until || 0))
          .replace("{daily_cut}", cutStr);
      }
      case "BELOW_BUFFER": {
        const dStr = rec.params?.date ? dayjs(rec.params.date).format(dateFormat) : "-";
        const bufferStr = formatValue(Number(rec.params?.buffer || 0));
        return t("rec_below_buffer")
          .replace("{date}", dStr)
          .replace("{buffer}", bufferStr);
      }
      case "LOW_CONFIDENCE":
        return t("rec_low_confidence");
      default:
        return "";
    }
  };

  return (
    <Box>
      {/* 1. Header & Controls Card */}
      <Box
        sx={{
          border: "1px solid",
          borderColor: paletteTokens.divider,
          borderRadius: 2,
          p: { xs: 2, md: 3 },
          mb: 3,
          backgroundColor: paletteTokens.bgPaper,
        }}
      >
        {forecast?.is_credit_wallet && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {language === "vi"
              ? "Thẻ tín dụng: biểu đồ hiển thị hạn mức khả dụng, không phải số dư tiền mặt. Hãy chọn ví thanh toán để xem dự báo trả sao kê."
              : "Credit card: chart tracks available credit limit, not cash balance. Select the linked payment wallet to forecast statement outflows."}
          </Alert>
        )}
        {!!forecast?.unassigned_credit_cards && (
          <Alert severity="warning" sx={{ mb: 2 }} action={
            <Button component={Link} to="/settings?tab=wallets" color="inherit" size="small">{t("forecast_link_wallets")}</Button>
          }>
            {t("forecast_unassigned_cards", { count: forecast.unassigned_credit_cards })}
          </Alert>
        )}
        <Grid container spacing={3} alignItems="center">
          <Grid item xs={12} md={7}>
            <Box display="flex" alignItems="center" flexWrap="wrap" gap={1}>
              <Typography component="h2" variant="h5" fontWeight={600} color={paletteTokens.textPrimary}>
                {t("forecast_title")}
              </Typography>
              <Tooltip title={t("forecast_limitations")}>
                <IconButton size="small" aria-label={t("forecast_limitations")} sx={{ color: "text.secondary" }}>
                  <InfoOutlinedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              {!isLoading && forecast?.low_confidence && (
                <Tooltip title={t("low_confidence_tooltip")}>
                  <Chip
                    label={t("low_confidence_badge")}
                    size="small"
                    sx={{ backgroundColor: paletteTokens.tint.warning12, color: paletteTokens.warning, borderColor: paletteTokens.warning }}
                    variant="outlined"
                  />
                </Tooltip>
              )}
              {isFetching && <CircularProgress size={16} sx={{ color: paletteTokens.primary }} />}
            </Box>
          </Grid>

          {/* Controls: Horizon & Safety buffer */}
          <Grid item xs={12} md={5}>
            <Box
              display="flex"
              flexWrap="wrap"
              gap={2}
              justifyContent={{ xs: "flex-start", md: "flex-end" }}
              alignItems="center"
            >
              {/* Horizon selector buttons */}
              <Box>
                <Typography variant="caption" color="text.secondary" display="block" mb={0.5}>
                  {t("forecast_horizon")}
                </Typography>
                <ButtonGroup variant="outlined" size="small" sx={{ borderColor: paletteTokens.divider }}>
                  <Button
                    onClick={() => handleDaysChange(30)}
                    variant="outlined"
                    sx={{
                      backgroundColor: days === 30 ? "rgba(37, 89, 65, 0.12)" : "transparent",
                      color: days === 30 ? paletteTokens.textPrimary : "text.secondary",
                      borderColor: paletteTokens.divider,
                    }}
                  >
                    30d
                  </Button>
                  <Button
                    onClick={() => handleDaysChange(60)}
                    variant="outlined"
                    sx={{
                      backgroundColor: days === 60 ? "rgba(37, 89, 65, 0.12)" : "transparent",
                      color: days === 60 ? paletteTokens.textPrimary : "text.secondary",
                      borderColor: paletteTokens.divider,
                    }}
                  >
                    60d
                  </Button>
                  <Button
                    onClick={() => handleDaysChange(90)}
                    variant="outlined"
                    sx={{
                      backgroundColor: days === 90 ? "rgba(37, 89, 65, 0.12)" : "transparent",
                      color: days === 90 ? paletteTokens.textPrimary : "text.secondary",
                      borderColor: paletteTokens.divider,
                    }}
                  >
                    90d
                  </Button>
                </ButtonGroup>
              </Box>

              {/* Safety buffer input */}
              <Box sx={{ minWidth: 170 }}>
                <Typography variant="caption" color="text.secondary" display="block" mb={0.5}>
                  {t("safety_buffer")}
                </Typography>
                <TextField
                  size="small"
                  fullWidth
                  value={bufferInput}
                  onChange={(e) => handleBufferChange(e.target.value)}
                  error={Boolean(bufferError)}
                  helperText={bufferError}
                  inputProps={{ "aria-label": t("safety_buffer"), inputMode: "numeric" }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <ShieldOutlinedIcon fontSize="small" sx={{ color: "text.secondary" }} />
                      </InputAdornment>
                    ),
                    endAdornment: (
                      <InputAdornment position="end">
                        <Typography variant="caption" color="text.secondary">
                          ₫
                        </Typography>
                      </InputAdornment>
                    ),
                  }}
                />
              </Box>
            </Box>
          </Grid>
        </Grid>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          alignItems={{ xs: "stretch", sm: "center" }}
          justifyContent="space-between"
          gap={2}
          sx={{ mt: 2.5, pt: 2, borderTop: 1, borderColor: "divider" }}
        >
          <Box>
            <Typography component="h3" variant="subtitle2" fontWeight={600}>
              {t("forecast_history_title")}
            </Typography>
            <Typography variant="body2" color="text.secondary" id="forecast-history-description">
              {t("forecast_history_hint")}
            </Typography>
          </Box>
          <Button
            variant="outlined"
            startIcon={isExporting ? <CircularProgress size={16} color="inherit" aria-hidden="true" /> : <DownloadOutlinedIcon />}
            aria-describedby="forecast-history-description"
            aria-busy={isExporting}
            disabled={isExporting}
            onClick={() => void handleHistoryExport()}
            sx={{ minHeight: 44, minWidth: 156, flexShrink: 0 }}
          >
            {t(isExporting ? "forecast_history_excel_loading" : "forecast_history_export_excel")}
          </Button>
        </Stack>
      </Box>

      {/* Error state */}
      {isError && (
        <Alert
          severity="error"
          sx={{ mb: 3 }}
          action={
            <Button color="inherit" size="small" onClick={() => refetch()} startIcon={<RefreshIcon />}>
              {t("retry")}
            </Button>
          }
        >
          {t("unable_to_load_data")}
        </Alert>
      )}

      {/* 2. Risk Alert Banner */}
      {!isLoading && forecast && (
        <Box sx={{ mb: 3 }}>
          {forecast.risk_level === "CRITICAL" && (
            <Alert
              severity="error"
              icon={<ErrorOutlineIcon fontSize="medium" />}
              sx={{
                backgroundColor: paletteTokens.tint.error12,
                color: paletteTokens.error,
                border: `1px solid ${paletteTokens.error}`,
                "& .MuiAlert-icon": { color: paletteTokens.error },
              }}
            >
              <Box display="flex" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}>
                <Box>
                  <Typography variant="subtitle1" fontWeight={700}>
                    {t("risk_critical")}
                  </Typography>
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    {t("risk_critical_desc")
                      .replace("{date}", forecast.first_negative_date ? dayjs(forecast.first_negative_date).format(dateFormat) : "-")
                      .replace("{shortfall}", formatValue(Number(forecast.max_shortfall)))}
                  </Typography>
                </Box>
                {forecast.low_confidence && (
                  <Tooltip title={t("low_confidence_tooltip")}>
                    <Chip
                      label={t("low_confidence_badge")}
                      size="small"
                      sx={{ backgroundColor: paletteTokens.tint.warning12, color: paletteTokens.warning, borderColor: paletteTokens.warning }}
                      variant="outlined"
                    />
                  </Tooltip>
                )}
              </Box>
            </Alert>
          )}

          {forecast.risk_level === "WARNING" && (
            <Alert
              severity="warning"
              icon={<WarningAmberIcon fontSize="medium" />}
              sx={{
                backgroundColor: paletteTokens.tint.warning12,
                color: paletteTokens.warning,
                border: `1px solid ${paletteTokens.warning}`,
                "& .MuiAlert-icon": { color: paletteTokens.warning },
              }}
            >
              <Box display="flex" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}>
                <Box>
                  <Typography variant="subtitle1" fontWeight={700}>
                    {t("risk_warning")}
                  </Typography>
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    {t("risk_warning_desc").replace(
                      "{date}",
                      forecast.first_warning_date ? dayjs(forecast.first_warning_date).format(dateFormat) : "-"
                    )}
                  </Typography>
                </Box>
                {forecast.low_confidence && (
                  <Tooltip title={t("low_confidence_tooltip")}>
                    <Chip
                      label={t("low_confidence_badge")}
                      size="small"
                      sx={{ backgroundColor: paletteTokens.tint.warning12, color: paletteTokens.warning, borderColor: paletteTokens.warning }}
                      variant="outlined"
                    />
                  </Tooltip>
                )}
              </Box>
            </Alert>
          )}

        </Box>
      )}

      {/* 3. 4 KPI Cards */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {isLoading ? (
          [1, 2, 3, 4].map((i) => (
            <Grid key={i} item xs={12} sm={6} lg={3}>
              <Box
                border="1px solid"
                borderColor={paletteTokens.divider}
                borderRadius={2}
                padding={3}
                height="100%"
                sx={{ backgroundColor: paletteTokens.bgCard }}
              >
                <Skeleton variant="text" width={110} height={20} />
                <Skeleton variant="rectangular" width="85%" height={32} sx={{ my: 1 }} />
                <Skeleton variant="text" width={140} height={16} />
              </Box>
            </Grid>
          ))
        ) : forecast ? (
          <>
            {/* Card 1: Current balance */}
            <Grid item xs={12} sm={6} lg={3}>
              <Box
                border="1px solid"
                borderColor={paletteTokens.divider}
                borderRadius={2}
                padding={3}
                height="100%"
                sx={{ backgroundColor: paletteTokens.bgCard }}
              >
                <Typography component="h3" variant="body2" color="text.secondary" mb={1}>
                  {t("kpi_current_balance")}
                </Typography>
                <Typography component="span" variant="h5" fontWeight={700} color="text.primary">
                  {formatValue(Number(forecast.current_balance))}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: "block" }}>
                  {t("range")}: {dayjs().format(dateFormat)}
                </Typography>
              </Box>
            </Grid>

            {/* Card 2: Projected end balance */}
            <Grid item xs={12} sm={6} lg={3}>
              <Box
                border="1px solid"
                borderColor={paletteTokens.divider}
                borderRadius={2}
                padding={3}
                height="100%"
                sx={{ backgroundColor: paletteTokens.bgCard }}
              >
                <Typography component="h3" variant="body2" color="text.secondary" mb={1}>
                  {t("kpi_projected_end")} (+{days}d)
                </Typography>
                <Typography
                  component="span"
                  variant="h5"
                  fontWeight={700}
                  color={Number(forecast.projected_end_balance) >= 0 ? "text.primary" : paletteTokens.error}
                >
                  {formatValue(Number(forecast.projected_end_balance))}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: "block" }}>
                  {dayjs().add(days, "day").format(dateFormat)}
                </Typography>
              </Box>
            </Grid>

            {/* Card 3: Lowest projected balance */}
            <Grid item xs={12} sm={6} lg={3}>
              <Box
                border="1px solid"
                borderColor={paletteTokens.divider}
                borderRadius={2}
                padding={3}
                height="100%"
                sx={{ backgroundColor: paletteTokens.bgCard }}
              >
                <Typography component="h3" variant="body2" color="text.secondary" mb={1}>
                  {t("kpi_lowest_balance")}
                </Typography>
                <Typography
                  component="span"
                  variant="h5"
                  fontWeight={700}
                  color={
                    Number(forecast.lowest_balance) < 0
                      ? paletteTokens.error
                      : Number(forecast.lowest_balance) < safetyBuffer
                      ? paletteTokens.warning
                      : "text.primary"
                  }
                >
                  {formatValue(Number(forecast.lowest_balance))}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: "block" }}>
                  {dayjs(forecast.lowest_balance_date).format(dateFormat)}
                </Typography>
              </Box>
            </Grid>

            {/* Card 4: Daily Burn Rate (EWMA) */}
            <Grid item xs={12} sm={6} lg={3}>
              <Box
                border="1px solid"
                borderColor={paletteTokens.divider}
                borderRadius={2}
                padding={3}
                height="100%"
                sx={{ backgroundColor: paletteTokens.bgCard }}
              >
                <Typography component="h3" variant="body2" color="text.secondary" mb={1}>
                  {t("kpi_daily_burn_rate")}
                </Typography>
                <Typography component="span" variant="h5" fontWeight={700} color="text.primary">
                  ~{formatValue(Number(forecast.daily_burn_rate))}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: "block" }}>
                  {forecast.history_days_used} {language === "vi" ? "ngày dữ liệu" : "days history"}
                </Typography>
              </Box>
            </Grid>
          </>
        ) : null}
      </Grid>

      {/* 4. ApexCharts Cash Flow Timeline Curve */}
      <Box
        sx={{
          border: "1px solid",
          borderColor: paletteTokens.divider,
          borderRadius: 2,
          p: { xs: 2, md: 3 },
          mb: 3,
          backgroundColor: paletteTokens.bgCard,
        }}
      >
        <Box
          display="flex"
          justifyContent="space-between"
          alignItems={{ xs: "flex-start", sm: "center" }}
          flexDirection={{ xs: "column", sm: "row" }}
          gap={1.5}
          mb={2}
        >
          <Box>
            <Typography component="h3" variant="h6" fontWeight={600} color={paletteTokens.textPrimary}>
              {t("chart_cashflow_title")}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {activeTimeline.length > 0
                ? language === "vi"
                  ? `Mô phỏng quỹ tiền: ${activeTimeline.length} ngày (từ ${dayjs(activeTimeline[0].date).format(dateFormat)} đến ${dayjs(activeTimeline[activeTimeline.length - 1].date).format(dateFormat)})`
                  : `Cash balance simulation: ${activeTimeline.length} days (from ${dayjs(activeTimeline[0].date).format(dateFormat)} to ${dayjs(activeTimeline[activeTimeline.length - 1].date).format(dateFormat)})`
                : language === "vi"
                ? `Mô phỏng quỹ tiền từ ${dayjs().format(dateFormat)} đến ${dayjs().add(days, "day").format(dateFormat)}`
                : `Balance simulation from ${dayjs().format(dateFormat)} to ${dayjs().add(days, "day").format(dateFormat)}`}
            </Typography>
          </Box>

          {/* Quick Horizon Pills (7d, 14d, 30d, all) */}
          <ButtonGroup size="small" variant="outlined" sx={{ borderRadius: 1.5, overflow: "hidden" }}>
            {viewRangeOptions.map((opt) => {
              const isSelected = viewRange === opt.value;
              return (
                <Button
                  key={String(opt.value)}
                  onClick={() => setViewRange(opt.value)}
                  sx={{
                    backgroundColor: isSelected ? "rgba(37, 89, 65, 0.16)" : "transparent",
                    color: isSelected ? paletteTokens.textPrimary : "text.secondary",
                    borderColor: paletteTokens.divider,
                    fontWeight: isSelected ? 600 : 400,
                    fontSize: "12px",
                    textTransform: "none",
                    px: 1.5,
                    py: 0.5,
                    "&:hover": {
                      backgroundColor: isSelected ? "rgba(37, 89, 65, 0.22)" : "rgba(37, 89, 65, 0.05)",
                      borderColor: paletteTokens.divider,
                    },
                  }}
                >
                  {opt.label}
                </Button>
              );
            })}
          </ButtonGroup>
        </Box>

        {/* Visual Legend */}
        <Box
          display="flex"
          alignItems="center"
          flexWrap="wrap"
          gap={2.5}
          sx={{
            pt: 1,
            pb: 1.5,
            mb: 2,
            borderTop: `1px solid ${paletteTokens.divider}`,
            borderBottom: `1px solid ${paletteTokens.divider}`,
            fontSize: "12px",
            color: "text.secondary",
          }}
        >
          {/* 🟢 Thu nhập / Lương */}
          <Box display="flex" alignItems="center" gap={0.8}>
            <Box
              sx={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                backgroundColor: paletteTokens.income,
                border: "1.5px solid #ffffff",
              }}
            />
            <span>{language === "vi" ? "Thu nhập / Lương" : "Income / Inflow"}</span>
          </Box>

          {/* 🔴 Chi cố định / Trả nợ */}
          <Box display="flex" alignItems="center" gap={0.8}>
            <Box
              sx={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                backgroundColor: paletteTokens.expense,
                border: "1.5px solid #ffffff",
              }}
            />
            <span>{language === "vi" ? "Chi cố định / Trả nợ" : "Fixed Expense / Debt"}</span>
          </Box>

          {/* 🟡 Điểm thấp nhất */}
          <Box display="flex" alignItems="center" gap={0.8}>
            <Box
              sx={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                backgroundColor: paletteTokens.warning,
                border: "1.5px solid #ffffff",
              }}
            />
            <span>{language === "vi" ? "Điểm thấp nhất kỳ" : "Lowest Balance Point"}</span>
          </Box>

          {/* --- Đường 0đ --- */}
          <Box display="flex" alignItems="center" gap={0.8}>
            <Box
              sx={{
                width: 16,
                height: 0,
                borderTop: `2px dashed ${paletteTokens.error}`,
              }}
            />
            <span>{language === "vi" ? "Mức 0đ (Nguy cơ cạn quỹ)" : "0 VND (Danger Line)"}</span>
          </Box>

          {/* --- Ngưỡng an toàn --- */}
          {safetyBuffer > 0 && (
            <Box display="flex" alignItems="center" gap={0.8}>
              <Box
                sx={{
                  width: 16,
                  height: 0,
                  borderTop: `2px dashed ${paletteTokens.warning}`,
                }}
              />
              <span>
                {t("safety_buffer")} ({formatValue(safetyBuffer)})
              </span>
            </Box>
          )}

          {/* --- Nút bật/tắt dải tin cậy 95% --- */}
          <Button
            type="button"
            aria-pressed={showConfidenceBands}
            onClick={() => setShowConfidenceBands(current => !current)}
            sx={{
              gap: 0.8,
              minHeight: 28,
              px: 1,
              py: 0.3,
              borderRadius: 1,
              color: paletteTokens.textSecondary,
              fontSize: "inherit",
              fontWeight: showConfidenceBands ? 600 : 400,
              backgroundColor: showConfidenceBands ? paletteTokens.tint.info12 : "transparent",
              border: `1px solid ${showConfidenceBands ? paletteTokens.chart.colors[2] : paletteTokens.divider}`,
              transition: "all 0.2s ease",
              "&:hover": {
                borderColor: paletteTokens.chart.colors[2],
              },
            }}
          >
            <Box
              sx={{
                width: 16,
                height: 0,
                borderTop: `2px dashed ${paletteTokens.chart.colors[2]}`,
              }}
            />
            {language === "vi" ? "Dải tin cậy 95% (Fan Chart)" : "95% Confidence Interval"}
          </Button>
        </Box>

        {isLoading ? (
          <Skeleton variant="rectangular" width="100%" height={360} sx={{ borderRadius: 2 }} />
        ) : chartConfig.series.length > 0 ? (
          <Box sx={{ minHeight: 360, width: "100%", position: "relative", overflow: "visible" }}>
            <Chart
              key={`chart-${viewRange}-${days}-${showConfidenceBands ? "band" : "line"}`}
              options={chartConfig.options}
              series={chartConfig.series}
              type={showConfidenceBands ? "rangeArea" : "area"}
              height={360}
            />
            <Box
              component="div"
              sx={{
                position: "absolute",
                width: 1,
                height: 1,
                padding: 0,
                margin: -1,
                overflow: "hidden",
                clip: "rect(0, 0, 0, 0)",
                whiteSpace: "nowrap",
                border: 0,
              }}
            >
              <Typography variant="subtitle2" component="h3">
                {t("chart_cashflow_title")} - {t("chart_summary")}
              </Typography>
              <p>
                {t("kpi_current_balance")}: {formatValue(Number(forecast?.current_balance || 0))},{" "}
                {t("kpi_projected_end")}: {formatValue(Number(forecast?.projected_end_balance || 0))},{" "}
                {t("kpi_lowest_balance")}: {formatValue(Number(forecast?.lowest_balance || 0))}
              </p>
            </Box>
          </Box>
        ) : (
          <Box py={8} textAlign="center">
            <Typography color="text.secondary">{t("unable_to_load_chart")}</Typography>
          </Box>
        )}
      </Box>

      {/* 5. Bottom Row: Smart Recommendations & Upcoming Fixed Events */}
      <Grid container spacing={3}>
        {/* Recommendations Column */}
        <Grid item xs={12} md={4}>
          <Box
            sx={{
              border: "1px solid",
              borderColor: paletteTokens.divider,
              borderRadius: 2,
              p: { xs: 2, md: 2.5 },
              height: "100%",
              backgroundColor: paletteTokens.bgCard,
            }}
          >
            <Box display="flex" alignItems="center" gap={1.5} mb={2}>
              <TipsAndUpdatesOutlinedIcon sx={{ color: paletteTokens.primary }} />
              <Typography component="h3" variant="h6" fontWeight={600} color="text.primary">
                {t("recommendations_title")}
              </Typography>
            </Box>

            {isLoading ? (
              [1, 2, 3].map((i) => <Skeleton key={i} variant="rounded" height={64} sx={{ mb: 1.5 }} />)
            ) : forecast?.recommendations && forecast.recommendations.length > 0 ? (
              <Box display="flex" flexDirection="column" gap={1.5}>
                {forecast.recommendations.map((rec: RecommendationItem, idx: number) => {
                  const borderColor = paletteTokens.divider;
                  const bgColor = paletteTokens.bgCard;

                  return (
                    <Box
                      key={idx}
                      sx={{
                        p: 2,
                        borderRadius: 2,
                        border: `1px solid ${borderColor}`,
                        backgroundColor: bgColor,
                      }}
                    >
                      <Typography variant="body2" sx={{ color: "text.primary", lineHeight: 1.5 }}>
                        {renderRecommendationText(rec)}
                      </Typography>
                    </Box>
                  );
                })}
              </Box>
            ) : (
              <Typography color="text.secondary">{t("no_upcoming_events")}</Typography>
            )}
          </Box>
        </Grid>

        {/* Upcoming Fixed Events Table Column */}
        <Grid item xs={12} md={8}>
          <Box
            sx={{
              border: "1px solid",
              borderColor: paletteTokens.divider,
              borderRadius: 2,
              p: { xs: 2, md: 2.5 },
              height: "100%",
              backgroundColor: paletteTokens.bgCard,
            }}
          >
            <Box display="flex" alignItems="center" gap={1.5} mb={2}>
              <EventNoteOutlinedIcon sx={{ color: paletteTokens.primary }} />
              <Typography component="h3" variant="h6" fontWeight={600} color="text.primary">
                {t("upcoming_events_title")}
              </Typography>
            </Box>

            {isLoading ? (
              <Skeleton variant="rectangular" height={220} sx={{ borderRadius: 2 }} />
            ) : upcomingEvents.length > 0 ? (
              <TableContainer sx={{ maxHeight: 460, overflowX: "auto" }}>
                <Table size="small" stickyHeader sx={{ "& td, & th": { px: 1.25 } }}>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ backgroundColor: paletteTokens.bgCard, color: paletteTokens.textSecondary, whiteSpace: "nowrap" }}>{t("col_date")}</TableCell>
                      <TableCell sx={{ backgroundColor: paletteTokens.bgCard, color: paletteTokens.textSecondary, whiteSpace: "nowrap" }}>
                        {t("col_event_title")}
                      </TableCell>
                      <TableCell sx={{ backgroundColor: paletteTokens.bgCard, color: paletteTokens.textSecondary, whiteSpace: "nowrap" }}>
                        {t("col_event_source")}
                      </TableCell>
                      <TableCell align="right" sx={{ backgroundColor: paletteTokens.bgCard, color: paletteTokens.textSecondary, whiteSpace: "nowrap" }}>
                        {t("col_value")}
                      </TableCell>
                      <TableCell align="right" sx={{ backgroundColor: paletteTokens.bgCard, color: paletteTokens.textSecondary, whiteSpace: "nowrap" }}>
                        {language === "vi" ? "Số dư sau" : "Balance"}
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {upcomingEvents.map((ev) => {
                      const isIncome = ev.amount >= 0;
                      return (
                        <TableRow key={ev.id} hover sx={{ "&:last-child td, &:last-child th": { border: 0 } }}>
                          <TableCell sx={{ color: paletteTokens.textSecondary, fontSize: "12px", whiteSpace: "nowrap" }}>
                            {dayjs(ev.date).format(dateFormat)}
                          </TableCell>
                          <TableCell sx={{ color: paletteTokens.textPrimary, fontWeight: 500, fontSize: "13px" }}>{ev.title}</TableCell>
                          <TableCell>
                            <Chip
                              label={getSourceLabel(ev.source)}
                              size="small"
                              variant="outlined"
                              sx={{
                                borderColor: paletteTokens.controlBorder,
                                color: paletteTokens.textSecondary,
                                fontSize: "11px",
                                height: 22,
                              }}
                            />
                          </TableCell>
                          <TableCell
                            align="right"
                            sx={{
                              color: isIncome ? paletteTokens.primary : paletteTokens.error,
                              fontWeight: 600,
                              fontSize: "13px",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {isIncome ? `+${formatValue(ev.amount)}` : `-${formatValue(Math.abs(ev.amount))}`}
                          </TableCell>
                          <TableCell
                            align="right"
                            sx={{
                              color: ev.balanceAfter >= 0 ? paletteTokens.textPrimary : paletteTokens.error,
                              fontSize: "13px",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {formatValue(ev.balanceAfter)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : (
              <Box py={6} textAlign="center">
                <Typography color="text.secondary">{t("no_upcoming_events")}</Typography>
              </Box>
            )}
          </Box>
        </Grid>
      </Grid>
    </Box>
  );
}
