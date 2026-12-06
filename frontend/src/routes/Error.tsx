import { Link, useRouteError } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";
import { Box, Button, Typography } from "@mui/material";

function Error() {
  const error: any = useRouteError();
  const { t } = useLanguage();

  return (
    <Box
      id="error-page"
      sx={{
        color: "text.primary",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        gap: 1.5,
        mt: 16,
        px: 2,
        textAlign: "center",
      }}
    >
      <Typography
        component="span"
        sx={{ color: "text.secondary", fontSize: "6rem", fontWeight: 700, lineHeight: 1 }}
      >
        {error?.status || 500}
      </Typography>
      <Typography component="h1" variant="h4" fontWeight={700} sx={{ mt: 2 }}>
        Oops!
      </Typography>
      <Typography variant="body1">{t("err_unexpected")}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ fontStyle: "italic" }}>
        {error?.statusText || error?.message}
      </Typography>
      <Button component={Link} to="/" variant="contained" color="primary" sx={{ mt: 2 }}>
        {t("back_to_home")}
      </Button>
    </Box>
  );
}

export default Error;
