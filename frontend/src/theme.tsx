import "@fontsource/inter";
import { Components, createTheme, PaletteOptions, Theme } from "@mui/material";
import { TypographyOptions } from "@mui/material/styles/createTypography";

export const paletteTokens = {
  primary: "#255941",
  primaryHover: "#1b4532",
  primaryContrastText: "#ffffff",
  success: "#216342",
  income: "#216342",
  error: "#a03239",
  expense: "#a03239",
  warning: "#754811",
  info: "#546055",
  bgDefault: "#f5f5ef",
  bgPaper: "#fffefa",
  bgCard: "#fffefa",
  elevated: "#fffefa",
  bgSidebar: "#fdfdf8",
  divider: "#d9dfd3",
  controlBorder: "#798578",
  textPrimary: "#222a25",
  textSecondary: "#546055",
  tint: {
    primary12: "rgba(37, 89, 65, 0.12)",
    success12: "rgba(33, 99, 66, 0.12)",
    error12: "rgba(160, 50, 57, 0.12)",
    warning12: "rgba(117, 72, 17, 0.12)",
    info12: "rgba(84, 96, 85, 0.12)",
  },
  chart: {
    colors: ["#30674a", "#946125", "#596a81", "#885773", "#626d49"],
    neutral: "#6B7280",
    other: "#6B7280",
    expense: "#a03239",
  },
};

export type SeverityLevel = "ok" | "warning" | "danger" | "neutral";
export type BudgetStatus = "normal" | "approaching" | "exceeded";

export function getStatusColorsBySeverity(level: SeverityLevel) {
  switch (level) {
    case "danger":
      return {
        color: paletteTokens.error,
        bg: paletteTokens.tint.error12,
        progressColor: paletteTokens.error,
      };
    case "warning":
      return {
        color: paletteTokens.warning,
        bg: paletteTokens.tint.warning12,
        progressColor: paletteTokens.warning,
      };
    case "ok":
      return {
        color: paletteTokens.success,
        bg: paletteTokens.tint.success12,
        progressColor: paletteTokens.success,
      };
    case "neutral":
    default:
      return {
        color: paletteTokens.textSecondary,
        bg: "rgba(37, 89, 65, 0.06)",
        progressColor: paletteTokens.textSecondary,
      };
  }
}

export function mapBudgetSeverity(status: BudgetStatus): SeverityLevel {
  if (status === "exceeded") return "danger";
  if (status === "approaching") return "warning";
  return "ok";
}

export function statusColors(status: BudgetStatus) {
  return getStatusColorsBySeverity(mapBudgetSeverity(status));
}

export const appTheme = createTheme({
  palette: {
    mode: "light",
    primary: {
      main: "#255941",
    },
    success: {
      main: "#255941",
      light: "#216342",
      contrastText: "#ffffff",
    },
    error: {
      main: "#a03239",
    },
    warning: {
      main: "#754811",
    },
    info: {
      main: "#546055",
      light: "#727e72",
      dark: "#3c4b3d",
      contrastText: "#ffffff",
    },
    background: {
      default: "#f5f5ef", //background
      paper: "#fffefa", //borders and dividers
    },
    divider: "#d9dfd3",
    text: {
      primary: "#222a25",
      secondary: "#546055",
    },
  } as PaletteOptions,
  typography: {
    fontFamily: ["Inter", "sans-serif"].join(","),
  } as TypographyOptions,
  components: {
    MuiAlert: {
      styleOverrides: {
        standardError: { color: paletteTokens.error, backgroundColor: paletteTokens.tint.error12 },
        standardWarning: { color: paletteTokens.warning, backgroundColor: paletteTokens.tint.warning12 },
        standardInfo: { color: paletteTokens.info, backgroundColor: paletteTokens.tint.info12 },
        standardSuccess: { color: paletteTokens.success, backgroundColor: paletteTokens.tint.success12 },
      },
    },
    MuiButton: {
      defaultProps: {
        disableRipple: true,
      },
      styleOverrides: {
        root: {
          boxShadow: "none",
          textTransform: "none",
          borderRadius: 8,
          fontWeight: 600,
          transition:
            "transform 0.12s cubic-bezier(0.25, 1, 0.5, 1), background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease",
          "&:active": {
            transform: "scale(0.98)",
          },
          "&.Mui-focusVisible": {
            outline: "2px solid #255941",
            outlineOffset: 2,
          },
        },
        containedPrimary: {
          backgroundColor: "#255941",
          "&:hover": {
            backgroundColor: "#1b4532",
          },
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          transition:
            "transform 0.12s cubic-bezier(0.25, 1, 0.5, 1), background-color 0.15s ease, color 0.15s ease",
          "&:hover": {
            transform: "scale(1.05)",
          },
          "&:active": {
            transform: "scale(0.95)",
          },
          "&.Mui-focusVisible": {
            outline: "2px solid #255941",
            outlineOffset: 2,
          },
        },
      },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: {
          backgroundColor: "#e6eee4",
          borderRadius: 4,
          overflow: "hidden",
        },
        bar: {
          transition: "transform 0.4s cubic-bezier(0.25, 1, 0.5, 1)",
          borderRadius: 4,
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: ({ theme }) => ({
          backgroundColor: paletteTokens.bgCard,
          backgroundImage: "none",
          borderRadius: 14,
          border: `1px solid ${paletteTokens.divider}`,
          boxShadow: "0 24px 64px rgba(34, 42, 37, 0.20)",
          transition:
            "transform 0.2s cubic-bezier(0.25, 1, 0.5, 1), opacity 0.2s cubic-bezier(0.25, 1, 0.5, 1)",
          [theme.breakpoints.down("sm")]: {
            "&:not(.MuiDialog-paperFullScreen)": { margin: 16 },
            "&.MuiDialog-paperFullWidth:not(.MuiDialog-paperFullScreen)": { width: "calc(100% - 32px)" },
            "&.MuiDialog-paperScrollPaper:not(.MuiDialog-paperFullScreen)": { maxHeight: "calc(100% - 32px)" },
          },
        }),
        paperFullScreen: { border: 0, borderRadius: 0 },
      },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: ({ theme }) => ({
          fontSize: "1.25rem",
          fontWeight: 600,
          color: paletteTokens.textPrimary,
          padding: "20px 24px 8px 24px",
          [theme.breakpoints.down("sm")]: { paddingInline: 16 },
        }),
      },
    },
    MuiDialogContent: {
      styleOverrides: {
        root: ({ theme }) => ({
          padding: "8px 24px 20px 24px",
          [theme.breakpoints.down("sm")]: { paddingInline: 16 },
        }),
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        input: {
          '&:is(:-webkit-autofill, :autofill)': {
            WebkitBoxShadow: `0 0 0 1000px ${paletteTokens.bgCard} inset`,
            boxShadow: `0 0 0 1000px ${paletteTokens.bgCard} inset`,
            WebkitTextFillColor: paletteTokens.textPrimary,
            color: paletteTokens.textPrimary,
            caretColor: paletteTokens.textPrimary,
            borderRadius: 'inherit',
          },
        },
        root: {
          borderRadius: 8,
          backgroundColor: "#fffefa",
          transition: "border-color 0.15s ease, background-color 0.15s ease",
          "& .MuiOutlinedInput-notchedOutline": {
            borderColor: "#798578",
            transition: "border-color 0.15s ease, box-shadow 0.15s ease",
          },
          "&:hover .MuiOutlinedInput-notchedOutline": {
            borderColor: "#777777",
          },
          "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
            borderColor: "#255941",
          },
        },
      },
    },
    MuiRadio: {
      styleOverrides: {
        root: {
          color: "#546055",
          "&.Mui-checked": {
            color: "#255941",
          },
        },
      },
    },
    MuiCheckbox: {
      styleOverrides: {
        root: {
          color: "#546055",
          "&.Mui-checked": {
            color: "#255941",
          },
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: "none",
        },
        outlined: {
          backgroundColor: paletteTokens.bgCard,
          borderColor: paletteTokens.divider,
          borderRadius: 8,
        },
      },
    },
    MuiDataGrid: {
      styleOverrides: {
        root: {
          backgroundColor: paletteTokens.bgCard,
          borderRadius: 8,
          border: `1px solid ${paletteTokens.divider}`,
          "& .MuiDataGrid-withBorderColor": {
            borderColor: paletteTokens.divider,
          },
        },
      },
    },
  } as Components<Omit<Theme, "components">>,
});
