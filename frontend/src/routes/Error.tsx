import { useEffect, useRef } from "react";
import { isRouteErrorResponse, Link, useRouteError } from "react-router-dom";
import { Box, Button, Paper, Stack, Typography } from "@mui/material";
import { useLanguage } from "../context/LanguageContext";
import { paletteTokens } from "../theme";

export default function Error() {
  const error = useRouteError();
  const { t } = useLanguage();
  const heading = useRef<HTMLHeadingElement>(null);
  const status = isRouteErrorResponse(error) ? error.status : 500;
  const notFound = status === 404;

  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <Box component="main" id="error-page" sx={{ minHeight: "100dvh", display: "grid", placeItems: "center", p: 2 }}>
      <Paper variant="outlined" sx={{ width: "100%", maxWidth: 460, p: { xs: 3, sm: 4 } }}>
        <Stack spacing={2} alignItems="flex-start">
          <Typography color="text.secondary" fontWeight={600}>{status}</Typography>
          <Typography
            ref={heading}
            component="h1"
            variant="h4"
            tabIndex={-1}
            fontWeight={700}
            sx={{
              borderRadius: 1,
              "&:focus": {
                outline: `2px solid ${paletteTokens.primary}`,
                outlineOffset: "4px",
              },
            }}
          >
            {t(notFound ? "err_page_not_found" : "err_page_title")}
          </Typography>
          <Typography color="text.secondary">
            {t(notFound ? "err_page_not_found_detail" : "err_unexpected")}
          </Typography>
          <Stack direction="row" useFlexGap flexWrap="wrap" gap={1}>
            {!notFound && <Button variant="outlined" onClick={() => window.location.reload()}>{t("retry_load")}</Button>}
            <Button component={Link} to="/" variant="contained">{t("back_to_home")}</Button>
          </Stack>
        </Stack>
      </Paper>
    </Box>
  );
}
