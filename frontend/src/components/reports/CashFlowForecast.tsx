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
  InputAdornment,
  Skeleton,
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
import { grey } from "@mui/material/colors";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import TipsAndUpdatesOutlinedIcon from "@mui/icons-material/TipsAndUpdatesOutlined";
import EventNoteOutlinedIcon from "@mui/icons-material/EventNoteOutlined";
import ShieldOutlinedIcon from "@mui/icons-material/ShieldOutlined";
import RefreshIcon from "@mui/icons-material/Refresh";
import Chart from "react-apexcharts";
import { ApexOptions } from "apexcharts";
import dayjs from "dayjs";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { useForecast } from "../../hooks/api/useForecast";
import { useSnackbar } from 'notistack';
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";
import { useLanguage } from "../../context/LanguageContext";
import { formatValue } from "../../utils/utils";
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

  const handleBufferChange = (val: string) => {
    setBufferInput(val);
    if (!val || val.trim() === "") {
      setSafetyBuffer(0);
      setBufferError("");
      return;
    }
    const num = Number(val);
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

  const getSourceChipColor = (_src: string) => {
    return paletteTokens.controlBorder;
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

    // Y-axis annotations for zero danger line and safety buffer
    const yaxisAnnotations = [
      {
        y: 0,
        borderColor: paletteTokens.error,
        strokeDashArray: 3,
        label: {
          borderColor: paletteTokens.error,
          style: {
            color: paletteTokens.primaryContrastText,
            background: paletteTokens.error,
            fontSize: "11px",
            fontFamily: "Inter",
            fontWeight: 600,
          },
          text: language === "vi" ? "Mức 0đ (Nguy cơ cạn quỹ)" : "0 VND (Insolvency line)",
        },
      },
    ];

    if (safetyBuffer > 0) {
      yaxisAnnotations.push({
        y: safetyBuffer,
        borderColor: paletteTokens.warning,
        strokeDashArray: 4,
        label: {
          borderColor: paletteTokens.warning,
          style: {
            color: paletteTokens.primaryContrastText,
            background: paletteTokens.warning,
            fontSize: "11px",
            fontFamily: "Inter",
            fontWeight: 600,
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

    if (showConfidenceBands) {
      series.push({
        name: language === "vi" ? "Cận trên (95%)" : "Upper Bound (95%)",
        data: timeline.map((pt) => Number(pt.upper_95 ?? pt.balance)),
      });
      series.push({
        name: t("chart_balance_series"),
        data: balanceData,
      });
      series.push({
        name: language === "vi" ? "Cận dưới (95%)" : "Lower Bound (95%)",
        data: timeline.map((pt) => Number(pt.lower_95 ?? pt.balance)),
      });
      colors = ["#3b82f6", paletteTokens.textPrimary, "#f59e0b"];
      strokeWidths = [1.5, 2.5, 1.5];
      strokeDashes = [4, 0, 4];
    } else {
      series.push({
        name: t("chart_balance_series"),
        data: balanceData,
      });
      colors = [paletteTokens.textPrimary];
      strokeWidths = [2.5];
      strokeDashes = [0];
    }

    const options: ApexOptions = {
      theme: {
        mode: "dark",
      },
      chart: {
        id: "cashflow-forecast-line",
        type: "area",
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
        type: showConfidenceBands ? ["none", "gradient", "none"] : "gradient",
        gradient: {
          shadeIntensity: 1,
          opacityFrom: 0.28,
          opacityTo: 0.02,
          stops: [0, 90, 100],
        },
      },
      dataLabels: { enabled: false },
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
        theme: "dark",
        shared: false,
        intersect: false,
        custom: function ({ dataPointIndex }) {
          const pt = timeline[dataPointIndex];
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
            <div style="display: flex; justify-content: space-between; align-items: center; font-size: 11px; color: ${paletteTokens.textSecondary}; margin-top: 6px; padding-top: 6px; border-top: 1px dashed rgba(255,255,255,0.12);">
              <span>${language === "vi" ? "Khoảng tin cậy 95%:" : "95% Confidence:"}</span>
              <span style="font-weight: 600; color: #93c5fd; font-family: monospace;">${formatValue(lower95)} ~ ${formatValue(upper95)}</span>
            </div>
          ` : "";

          let eventsHtml = "";
          if (pt.fixed_events && pt.fixed_events.length > 0) {
            eventsHtml = `
              <div style="margin-top: 10px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.12);">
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
                            <span style="display: inline-block; padding: 1px 5px; border-radius: 3px; font-size: 9px; font-weight: 600; background: rgba(255,255,255,0.08); color: ${paletteTokens.textSecondary}; border: 1px solid rgba(255,255,255,0.12); flex-shrink: 0;">
                              ${sourceName}
                            </span>
                            <span style="color: #e2e8f0; text-overflow: ellipsis; overflow: hidden; white-space: nowrap; max-width: 170px;">
                              ${e.title}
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
            <div style="padding: 12px 14px; background: #18181b; border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.6); font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; min-width: 220px; max-width: 320px;">
              <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 4px;">
                <span style="font-size: 11px; color: ${paletteTokens.textSecondary}; font-weight: 500;">${dateStr}</span>
                ${
                  isLowest
                    ? `<span style="font-size: 10px; padding: 1px 6px; border-radius: 4px; background: rgba(250,173,20,0.15); color: ${paletteTokens.warning}; border: 1px solid ${paletteTokens.warning}; font-weight: 600;">${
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
        <Alert severity="info" sx={{ mb: 2 }}>{t("forecast_limitations")}</Alert>
        {!!forecast?.unassigned_credit_cards && (
          <Alert severity="warning" sx={{ mb: 2 }} action={
            <Button component={Link} to="/settings?tab=wallets" color="inherit" size="small">{t("forecast_link_wallets")}</Button>
          }>
            {t("forecast_unassigned_cards", { count: forecast.unassigned_credit_cards })}
          </Alert>
        )}
        <Button size="small" onClick={() => void downloadHistory().catch(() => enqueueSnackbar(t('forecast_history_error'), { variant: 'error' }))}>{t('forecast_history_export')}</Button>
        <Typography variant="caption" display="block" color="text.secondary" mb={2}>{t('forecast_history_hint')}</Typography>
        <Grid container spacing={3} alignItems="center">
          <Grid item xs={12} md={7}>
            <Box display="flex" alignItems="center" gap={1.5} mb={0.5}>
              <Typography component="h2" variant="h5" fontWeight={600} color="#fff">
                {t("forecast_title")}
              </Typography>
              {isFetching && <CircularProgress size={16} sx={{ color: paletteTokens.primary }} />}
            </Box>
            <Typography variant="body2" color="text.secondary">
              {t("forecast_subtitle")}
            </Typography>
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
                      backgroundColor: days === 30 ? "rgba(255, 255, 255, 0.12)" : "transparent",
                      color: days === 30 ? "#fff" : "text.secondary",
                      borderColor: paletteTokens.divider,
                    }}
                  >
                    30d
                  </Button>
                  <Button
                    onClick={() => handleDaysChange(60)}
                    variant="outlined"
                    sx={{
                      backgroundColor: days === 60 ? "rgba(255, 255, 255, 0.12)" : "transparent",
                      color: days === 60 ? "#fff" : "text.secondary",
                      borderColor: paletteTokens.divider,
                    }}
                  >
                    60d
                  </Button>
                  <Button
                    onClick={() => handleDaysChange(90)}
                    variant="outlined"
                    sx={{
                      backgroundColor: days === 90 ? "rgba(255, 255, 255, 0.12)" : "transparent",
                      color: days === 90 ? "#fff" : "text.secondary",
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
                  inputProps={{ "aria-label": t("safety_buffer") }}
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

          {forecast.risk_level === "SAFE" && forecast.low_confidence && (
            <Alert
              severity="info"
              sx={{
                backgroundColor: "rgba(255, 255, 255, 0.04)",
                color: paletteTokens.textSecondary,
                border: `1px solid ${paletteTokens.divider}`,
              }}
            >
              <Typography variant="body2">
                {t("low_confidence_tooltip")}
              </Typography>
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
            <Typography component="h3" variant="h6" fontWeight={600} color="#fff">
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
                    backgroundColor: isSelected ? "rgba(255, 255, 255, 0.16)" : "transparent",
                    color: isSelected ? "#ffffff" : "text.secondary",
                    borderColor: paletteTokens.divider,
                    fontWeight: isSelected ? 600 : 400,
                    fontSize: "12px",
                    textTransform: "none",
                    px: 1.5,
                    py: 0.5,
                    "&:hover": {
                      backgroundColor: isSelected ? "rgba(255, 255, 255, 0.22)" : "rgba(255, 255, 255, 0.05)",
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
          <Box
            display="flex"
            alignItems="center"
            gap={0.8}
            onClick={() => setShowConfidenceBands(!showConfidenceBands)}
            sx={{
              cursor: "pointer",
              px: 1,
              py: 0.3,
              borderRadius: 1,
              backgroundColor: showConfidenceBands ? "rgba(59, 130, 246, 0.15)" : "transparent",
              border: `1px solid ${showConfidenceBands ? "#3b82f6" : paletteTokens.divider}`,
              transition: "all 0.2s ease",
              "&:hover": {
                borderColor: "#3b82f6",
              },
            }}
          >
            <Box
              sx={{
                width: 16,
                height: 0,
                borderTop: "2px dashed #3b82f6",
              }}
            />
            <span style={{ color: showConfidenceBands ? "#93c5fd" : "inherit", fontWeight: showConfidenceBands ? 600 : 400 }}>
              {language === "vi" ? "Dải tin cậy 95% (Fan Chart)" : "95% Confidence Interval"}
            </span>
          </Box>
        </Box>

        {isLoading ? (
          <Skeleton variant="rectangular" width="100%" height={360} sx={{ borderRadius: 2 }} />
        ) : chartConfig.series.length > 0 ? (
          <Box sx={{ minHeight: 360, width: "100%", position: "relative" }}>
            <Chart key={`chart-${viewRange}-${days}`} options={chartConfig.options} series={chartConfig.series} type="area" height={360} />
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
        <Grid item xs={12} md={5}>
          <Box
            sx={{
              border: "1px solid",
              borderColor: paletteTokens.divider,
              borderRadius: 2,
              p: { xs: 2, md: 3 },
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
        <Grid item xs={12} md={7}>
          <Box
            sx={{
              border: "1px solid",
              borderColor: paletteTokens.divider,
              borderRadius: 2,
              p: { xs: 2, md: 3 },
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
              <TableContainer sx={{ maxHeight: 360 }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ backgroundColor: paletteTokens.bgCard, color: paletteTokens.textSecondary }}>{t("col_date")}</TableCell>
                      <TableCell sx={{ backgroundColor: paletteTokens.bgCard, color: paletteTokens.textSecondary }}>
                        {t("col_event_title")}
                      </TableCell>
                      <TableCell sx={{ backgroundColor: paletteTokens.bgCard, color: paletteTokens.textSecondary }}>
                        {t("col_event_source")}
                      </TableCell>
                      <TableCell align="right" sx={{ backgroundColor: paletteTokens.bgCard, color: paletteTokens.textSecondary }}>
                        {t("col_value")}
                      </TableCell>
                      <TableCell align="right" sx={{ backgroundColor: paletteTokens.bgCard, color: paletteTokens.textSecondary }}>
                        {t("col_event_balance_after")}
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {upcomingEvents.map((ev) => {
                      const isIncome = ev.amount >= 0;
                      return (
                        <TableRow key={ev.id} hover sx={{ "&:last-child td, &:last-child th": { border: 0 } }}>
                          <TableCell sx={{ color: grey[400], fontSize: "12px", whiteSpace: "nowrap" }}>
                            {dayjs(ev.date).format(dateFormat)}
                          </TableCell>
                          <TableCell sx={{ color: "#fff", fontWeight: 500, fontSize: "13px" }}>{ev.title}</TableCell>
                          <TableCell>
                            <Chip
                              label={getSourceLabel(ev.source)}
                              size="small"
                              variant="outlined"
                              sx={{
                                borderColor: getSourceChipColor(ev.source),
                                color: getSourceChipColor(ev.source),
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
                              color: ev.balanceAfter >= 0 ? "#fff" : paletteTokens.error,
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
