import { useState, useEffect } from "react";
import { Box } from "@mui/material";
import AppDrawer, {
  SIDEBAR_WIDTH,
  SIDEBAR_COLLAPSED_WIDTH,
  TOPBAR_HEIGHT,
  MOBILE_NAV_HEIGHT,
} from "../components/AppDrawer";
import RequireAuth from "../components/auth/RequireAuth";
import { useLanguage } from "../context/LanguageContext";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { paletteTokens } from "../theme";
import WalletSelector from '../components/WalletSelector';

function Root() {
  const { t } = useLanguage();
  const prefersReducedMotion = usePrefersReducedMotion();

  // Default state on every page load: sidebar OPEN (collapsed = false).
  // NO persistence in localStorage (per Yêu cầu 2).
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const handleToggleCollapse = () => setCollapsed((previous) => !previous);

  // When prefers-reduced-motion is active, immediately dispatch resize on collapse change
  useEffect(() => {
    if (prefersReducedMotion) {
      window.dispatchEvent(new Event("resize"));
    }
  }, [collapsed, prefersReducedMotion]);

  // Transitionend handler: dispatch exactly ONE resize event after transition completes
  const handleTransitionEnd = (e: React.TransitionEvent<HTMLElement>) => {
    if (e.target === e.currentTarget && (e.propertyName === "width" || e.propertyName === "margin-left")) {
      window.dispatchEvent(new Event("resize"));
    }
  };

  const currentSidebarWidth = collapsed
    ? SIDEBAR_COLLAPSED_WIDTH
    : SIDEBAR_WIDTH;

  const transitionDuration = prefersReducedMotion ? "none" : "0.2s cubic-bezier(0.4, 0, 0.2, 1)";
  const transitionStyle = prefersReducedMotion
    ? "none"
    : `margin-left ${transitionDuration}, width ${transitionDuration}`;

  return (
    <Box
      sx={{
        minHeight: "100vh",
        position: "relative",
        overflowX: "hidden",
        backgroundColor: paletteTokens.bgDefault,
        "&::before": {
          content: '""',
          position: "fixed",
          inset: { xs: 0, md: `0 0 0 ${currentSidebarWidth}px` },
          background: "url('/dashboard-bg.jpg') center 64% / cover no-repeat",
          filter: "blur(8px)",
          opacity: 0.09,
          pointerEvents: "none",
          "@media print": { display: "none" },
        },
      }}
    >
      {/* Accessible Skip Link (WCAG 2.4.1 Bypass Blocks) */}
      <Box
        component="a"
        href="#main-content"
        sx={{
          position: "fixed",
          top: "-100px",
          left: 16,
          zIndex: 99999,
          backgroundColor: paletteTokens.primary,
          color: paletteTokens.primaryContrastText,
          px: 2.5,
          py: 1.25,
          borderRadius: "8px",
          fontWeight: 600,
          fontSize: "14px",
          textDecoration: "none",
          boxShadow: "0 4px 16px rgba(0, 0, 0, 0.6)",
          transition: prefersReducedMotion ? "none" : "top 0.2s ease-in-out",
          "&:focus": {
            top: 16,
            outline: `2px solid ${paletteTokens.primary}`,
            outlineOffset: 2,
          },
        }}
      >
        {t("skip_to_content")}
      </Box>

      {/* Main navigation & content layer */}
      <Box
        sx={{
          position: "relative",
          zIndex: 1,
          display: "flex",
          minHeight: "100vh",
          width: "100%",
        }}
      >
        <AppDrawer
          collapsed={collapsed}
          onToggleCollapse={handleToggleCollapse}
          showWallet
        />

        <Box
          component="main"
          id="main-content"
          tabIndex={-1}
          onTransitionEnd={handleTransitionEnd}
          sx={{
            flexGrow: 1,
            minWidth: 0,
            ml: { xs: 0, md: `${currentSidebarWidth}px` },
            mt: `${TOPBAR_HEIGHT}px`,
            p: { xs: 2, sm: 2.5, md: 3, lg: 3.5 },
            pb: { xs: `calc(${MOBILE_NAV_HEIGHT + 16}px + env(safe-area-inset-bottom))`, md: 3.5 },
            width: {
              xs: "100%",
              md: `calc(100% - ${currentSidebarWidth}px)`,
            },
            maxWidth: "1600px",
            boxSizing: "border-box",
            transition: transitionStyle,
            outline: "none",
            "@media print": {
              ml: "0 !important",
              mt: "0 !important",
              p: "0 !important",
              width: "100% !important",
              maxWidth: "100% !important",
            },
          }}
        >
          <Box sx={{ display: { xs: "block", md: "none" } }}><WalletSelector /></Box>
          <RequireAuth />
        </Box>
      </Box>
    </Box>
  );
}

export default Root;
