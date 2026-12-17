import { Box, Button, Typography } from "@mui/material";
import { Outlet } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";
import { paletteTokens } from "../theme";

function AuthRoot() {
  const { language, toggleLanguage } = useLanguage();
  return (
    <Box
      sx={{ display: "flex", flexDirection: { xs: "column", md: "row" }, minHeight: "100dvh" }}
    >
      <Box
        sx={{
          flex: { xs: "0 0 152px", md: 1 },
          position: "relative",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          minHeight: { xs: 152, md: "100dvh" },
        }}
      >
        {/* Background image layer with blur and overlay */}
        <Box
          sx={{
            position: "absolute",
            inset: -15,
            backgroundImage: "url('/auth-bg.png')",
            backgroundSize: "cover",
            backgroundPosition: "center",
            filter: "saturate(0.72) brightness(1.08)",
            transform: "scale(1.08)",
            zIndex: 0,
          }}
        />
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            backgroundColor: "rgba(19, 32, 26, 0.30)",
            zIndex: 1,
          }}
        />

        <Box
          sx={{
            position: "relative",
            zIndex: 2,
            p: { xs: 2, md: 5 },
            display: "flex",
            alignItems: "center",
            gap: 1.5,
          }}
        >
          <Box
            component="img"
            src="/logo.png"
            alt=""
            sx={{
              width: 38,
              height: 38,
              objectFit: "contain",
            }}
          />
          <Typography
            variant="h6"
            component="div"
            fontWeight={700}
            sx={{
              color: "#ffffff",
              letterSpacing: "0.5px",
              textShadow: "0 2px 4px rgba(0,0,0,0.6)",
            }}
          >
            MoneyManager
          </Typography>
        </Box>
      </Box>
      <Box
        component="main"
        sx={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          position: "relative",
          minWidth: 0,
          px: { xs: 3, sm: 5 },
          py: { xs: 7, md: 10 },
        }}
      >
        <Box sx={{ position: "absolute", top: 12, right: { xs: 16, md: 32 } }}>
          <Button
            onClick={toggleLanguage}
            variant="outlined"
            size="small"
            sx={{
              height: 34,
              px: 1.5,
              borderRadius: "20px",
              color: paletteTokens.textPrimary,
              borderColor: paletteTokens.controlBorder,
              background: paletteTokens.bgPaper,
              backdropFilter: "blur(8px)",
              fontSize: "13px",
              fontWeight: 600,
              letterSpacing: 0.5,
              textTransform: "none",
              transition: "all 0.25s ease",
              "&:hover": {
                borderColor: paletteTokens.primary,
                background: paletteTokens.tint.primary12,
              },
            }}
          >
            {language === "vi" ? "🇻🇳 VI" : "🇺🇸 EN"}
          </Button>
        </Box>
        <Outlet />
      </Box>
    </Box>
  );
}

export default AuthRoot;
