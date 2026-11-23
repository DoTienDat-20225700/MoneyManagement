import { ReactNode } from "react";
import { Box, Link, Stack, Typography } from "@mui/material";
import ArrowBackOutlinedIcon from "@mui/icons-material/ArrowBackOutlined";
import { Link as RouterLink } from "react-router-dom";
import { useLanguage } from "../../context/LanguageContext";
import { paletteTokens } from "../../theme";

interface Props {
  title: string;
  description: string;
  icon: ReactNode;
  children: ReactNode;
  showBack?: boolean;
  warning?: boolean;
}

export default function RecoveryLayout({ title, description, icon, children, showBack = true, warning = false }: Props) {
  const { t } = useLanguage();
  return (
    <Stack spacing={3} sx={{ width: "100%", maxWidth: 400 }}>
      {showBack && (
        <Link component={RouterLink} to="/auth/sign-in" underline="hover" color="text.secondary"
          sx={{ display: "inline-flex", alignItems: "center", gap: 1, alignSelf: "flex-start", minHeight: 44, typography: "body2" }}>
          <ArrowBackOutlinedIcon fontSize="small" />{t("reset_back_to_sign_in")}
        </Link>
      )}
      <Box>
        <Box aria-hidden="true" sx={{ display: "flex", alignItems: "center", justifyContent: "center", width: 48, height: 48, borderRadius: 2,
          bgcolor: warning ? paletteTokens.tint.warning12 : paletteTokens.tint.success12,
          color: warning ? paletteTokens.warning : paletteTokens.success, mb: 3 }}>
          {icon}
        </Box>
        <Typography component="h1" variant="h5" fontWeight={600} lineHeight={1.6}>{title}</Typography>
        <Typography color="text.secondary" variant="body2" mt={1}>{description}</Typography>
      </Box>
      {children}
    </Stack>
  );
}
