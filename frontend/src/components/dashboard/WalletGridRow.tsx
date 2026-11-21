import CloseIcon from "@mui/icons-material/Close";
import DoneIcon from "@mui/icons-material/Done";
import ModeEditIcon from "@mui/icons-material/ModeEdit";
import { Box, Grid, IconButton, Skeleton, Typography } from "@mui/material";
import { grey } from "@mui/material/colors";
import { useState } from "react";
import { Wallet } from "../../models/Wallet";
import { paletteTokens } from "../../theme";
import { formatValue } from "../../utils/utils";
import EditBalanceForm from "../forms/EditBalanceForm";
import { useLanguage } from "../../context/LanguageContext";

interface Props {
  wallet?: Wallet;
  isPending: boolean;
  isError: boolean;
}

function WalletGridRow(props: Props) {
  const { t } = useLanguage();
  const [isEditingBalance, setIsEditingBalance] = useState(false);

  return (
    <>
      <Grid item xs={12} lg={4}>
        <Box
          className="motion-slide-up stagger-1 interactive-card"
          border="1px solid"
          borderColor={paletteTokens.divider}
          borderRadius={2}
          padding={3}
          height={"100%"}
          sx={{ backgroundColor: paletteTokens.bgCard }}
        >
          <Typography component="h2" variant="body1" mb={1}>
            {t("balance")}
          </Typography>
          {props.isPending ? (
            <Skeleton variant="rectangular" width={210} height={50} />
          ) : props.isError ? (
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
              {t("unable_to_load_data")}
            </Typography>
          ) : (
            <Box display="flex" alignItems="center" gap={2}>
              {!isEditingBalance ? (
                <Typography component="span" variant="h5" fontWeight={600}>
                  {formatValue(props.wallet?.current_amount ?? 0)}
                </Typography>
              ) : (
                <EditBalanceForm setState={setIsEditingBalance} />
              )}
              <Box display={"flex"}>
                {isEditingBalance && (
                  <IconButton
                    form="editBalance"
                    sx={{
                      borderRadius: 2,
                      color: grey[500],
                      "&:hover": { backgroundColor: grey[900] },
                    }}
                    size="small"
                    type="submit"
                    aria-label={t("save")}
                  >
                    <DoneIcon />
                  </IconButton>
                )}

                <IconButton
                  onClick={() => setIsEditingBalance(!isEditingBalance)}
                  sx={{
                    borderRadius: 2,
                    color: grey[500],
                    "&:hover": { backgroundColor: grey[900] },
                  }}
                  size="small"
                  aria-label={isEditingBalance ? t("cancel") : t("edit_balance")}
                >
                  {isEditingBalance ? <CloseIcon /> : <ModeEditIcon />}
                </IconButton>
              </Box>
            </Box>
          )}
        </Box>
      </Grid>
      <Grid item xs={12} sm={6} lg={4}>
        <Box
          className="motion-slide-up stagger-2 interactive-card"
          border="1px solid"
          borderColor={paletteTokens.divider}
          borderRadius={2}
          padding={3}
          height={"100%"}
          sx={{ backgroundColor: paletteTokens.bgCard }}
        >
          <Typography component="h2" variant="body1" mb={1}>
            {t("monthly_earnings")}
          </Typography>
          {props.isPending ? (
            <Skeleton variant="rectangular" width={210} height={50} />
          ) : props.isError ? (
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
              {t("unable_to_load_data")}
            </Typography>
          ) : (
            <Box display="flex" alignItems="center" gap={2}>
              <Typography component="span" variant="h5" fontWeight={600} sx={{ color: paletteTokens.success }}>
                +{formatValue(Math.abs(Number(props.wallet?.monthly_earnings || 0)))}
              </Typography>
            </Box>
          )}
        </Box>
      </Grid>
      <Grid item xs={12} sm={6} lg={4}>
        <Box
          className="motion-slide-up stagger-3 interactive-card"
          border="1px solid"
          borderColor={paletteTokens.divider}
          borderRadius={2}
          padding={3}
          height={"100%"}
          sx={{ backgroundColor: paletteTokens.bgCard }}
        >
          <Typography component="h2" variant="body1" mb={1}>
            {t("monthly_expenses")}
          </Typography>
          {props.isPending ? (
            <Skeleton variant="rectangular" width={210} height={50} />
          ) : props.isError ? (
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
              {t("unable_to_load_data")}
            </Typography>
          ) : (
            <Box display="flex" alignItems="center" gap={2}>
              <Typography component="span" variant="h5" fontWeight={600} sx={{ color: "text.primary" }}>
                -{formatValue(Math.abs(Number(props.wallet?.monthly_expenses || 0)))}
              </Typography>
            </Box>
          )}
        </Box>
      </Grid>
    </>
  );
}

export default WalletGridRow;
