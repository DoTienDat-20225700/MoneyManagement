import { useFinance } from '../context/FinanceContext';
import AccountDataSettings from '../components/AccountDataSettings';
import { useState } from "react";
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import PersonIcon from "@mui/icons-material/Person";
import LocalOfferIcon from "@mui/icons-material/LocalOffer";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import { grey } from "@mui/material/colors";
import { LocalizationProvider, DatePicker } from "@mui/x-date-pickers";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import dayjs, { Dayjs } from "dayjs";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSnackbar } from "notistack";
import { useAuth } from "../hooks/useAuth";
import useAxiosPrivate from "../hooks/useAxiosPrivate";
import { useLabels } from "../hooks/api/useLabels";
import { useLanguage } from "../context/LanguageContext";
import AddLabel from "../components/modals/AddLabel";
import { paletteTokens } from "../theme";

function Settings() {
  const { language, t } = useLanguage();
  const { profile, saveCycleDay } = useFinance();
  const { user, updateUser } = useAuth();
  const axiosPrivate = useAxiosPrivate();
  const queryClient = useQueryClient();
  const { getLabels, deleteLabel } = useLabels();
  const { enqueueSnackbar } = useSnackbar();
  const [_, setSearchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState<"general" | "labels">("general");
  const [deleteLabelTarget, setDeleteLabelTarget] = useState<{ id: number; name: string } | null>(null);

  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editFirstName, setEditFirstName] = useState("");
  const [editLastName, setEditLastName] = useState("");
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const handleStartEditProfile = () => {
    setEditFirstName(user?.first_name || "");
    setEditLastName(user?.last_name || "");
    setIsEditingProfile(true);
  };

  const handleCancelEditProfile = () => {
    setIsEditingProfile(false);
    setEditFirstName(user?.first_name || "");
    setEditLastName(user?.last_name || "");
  };

  const handleSaveProfile = async () => {
    const trimmedFirst = editFirstName.trim();
    const trimmedLast = editLastName.trim();

    if (trimmedFirst.length > 30 || trimmedLast.length > 30) {
      enqueueSnackbar(t("err_profile_update"), {
        variant: "error",
        autoHideDuration: 3000,
        anchorOrigin: { horizontal: "right", vertical: "bottom" },
      });
      return;
    }

    setIsSavingProfile(true);
    try {
      const response = await axiosPrivate.patch("/profile/", {
        first_name: trimmedFirst,
        last_name: trimmedLast,
      });
      updateUser({
        first_name: response.data.first_name,
        last_name: response.data.last_name,
      });
      setIsEditingProfile(false);
      enqueueSnackbar(t("profile_updated"), {
        variant: "success",
        autoHideDuration: 3000,
        anchorOrigin: { horizontal: "right", vertical: "bottom" },
      });
    } catch (error) {
      console.error(error);
      enqueueSnackbar(t("err_profile_update"), {
        variant: "error",
        autoHideDuration: 3000,
        anchorOrigin: { horizontal: "right", vertical: "bottom" },
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const [firstDayOfMonth, setFirstDayOfMonth] = useState<Dayjs>(dayjs().date(profile.monthly_cycle_start_day));
  const [savingCycle, setSavingCycle] = useState(false);
  const handleFirstDayChange = (value: Dayjs | null) => { if (value?.isValid()) setFirstDayOfMonth(value); };
  const handleSaveCycle = async () => {
    if (savingCycle) return;
    const day = firstDayOfMonth.date();
    if (day < 1 || day > 28) return;
    setSavingCycle(true);
    try {
      await saveCycleDay(day);
      enqueueSnackbar(t('first_day_saved'), { variant: 'success' });
    } catch {
      enqueueSnackbar(t('err_profile_update'), { variant: 'error' });
    } finally { setSavingCycle(false); }
  };

  const { data: labels, isLoading: isLoadingLabels } = useQuery({
    queryKey: ["labels"],
    queryFn: () => getLabels(),
  });

  const { mutate: deleteLabelMutate, isPending: isDeleting } = useMutation({
    mutationFn: (labelId: number) => deleteLabel(labelId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["labels"] });
      queryClient.invalidateQueries({ queryKey: ["wallet"] });
      enqueueSnackbar(t("label_deleted"), {
        variant: "success",
        autoHideDuration: 3000,
        anchorOrigin: { horizontal: "right", vertical: "bottom" },
      });
    },
    onError: (err: any) => {
      const errorMsg = !err?.response
        ? t("no_server_response")
        : t("err_label_delete");
      enqueueSnackbar(errorMsg, {
        variant: "error",
        autoHideDuration: 3000,
        anchorOrigin: { horizontal: "right", vertical: "bottom" },
      });
    },
  });

  const fullName =
    user && (user.first_name || user.last_name)
      ? [user.first_name, user.last_name].filter(Boolean).join(" ")
      : user?.email || "—";

  const email = user?.email || "—";

  return (
    <>
      <Typography component="h1" variant="h4" fontWeight={600} mb={4}>
        {t("settings")}
      </Typography>
      <Box
        sx={{
          display: "flex",
          flexDirection: { xs: "column", md: "row" },
          gap: { xs: 3, md: 6 },
          alignItems: "flex-start",
        }}
      >
        {/* Navigation Sidebar */}
        <Box
          component="nav"
          sx={{
            width: { xs: "100%", md: 240 },
            flexShrink: 0,
            bgcolor: paletteTokens.bgCard,
            borderRadius: 3,
            p: 1,
            border: `1px solid ${paletteTokens.divider}`,
          }}
        >
          <List disablePadding>
            <ListItem disablePadding sx={{ mb: 0.5 }}>
              <ListItemButton
                selected={activeTab === "general"}
                onClick={() => setActiveTab("general")}
                sx={{
                  borderRadius: 2,
                  py: 1.2,
                  px: 2,
                  color: activeTab === "general" ? paletteTokens.primary : paletteTokens.textSecondary,
                  bgcolor:
                    activeTab === "general"
                      ? `${paletteTokens.tint.primary12} !important`
                      : "transparent",
                  "&:hover": {
                    bgcolor: "rgba(255, 255, 255, 0.04)",
                    color: paletteTokens.textPrimary,
                  },
                  transition: "all 0.2s ease",
                }}
              >
                <ListItemIcon
                  sx={{
                    color: "inherit",
                    minWidth: 40,
                  }}
                >
                  <PersonIcon />
                </ListItemIcon>
                <ListItemText
                  primary={t("general")}
                  primaryTypographyProps={{
                    fontWeight: activeTab === "general" ? 600 : 400,
                    fontSize: "0.95rem",
                  }}
                />
              </ListItemButton>
            </ListItem>

            <ListItem disablePadding>
              <ListItemButton
                selected={activeTab === "labels"}
                onClick={() => setActiveTab("labels")}
                sx={{
                  borderRadius: 2,
                  py: 1.2,
                  px: 2,
                  color: activeTab === "labels" ? paletteTokens.primary : paletteTokens.textSecondary,
                  bgcolor:
                    activeTab === "labels"
                      ? `${paletteTokens.tint.primary12} !important`
                      : "transparent",
                  "&:hover": {
                    bgcolor: "rgba(255, 255, 255, 0.04)",
                    color: paletteTokens.textPrimary,
                  },
                  transition: "all 0.2s ease",
                }}
              >
                <ListItemIcon
                  sx={{
                    color: "inherit",
                    minWidth: 40,
                  }}
                >
                  <LocalOfferIcon />
                </ListItemIcon>
                <ListItemText
                  primary={t("labels")}
                  primaryTypographyProps={{
                    fontWeight: activeTab === "labels" ? 600 : 400,
                    fontSize: "0.95rem",
                  }}
                />
              </ListItemButton>
            </ListItem>
          </List>
        </Box>

        {/* Content Container */}
        <Container disableGutters sx={{ flex: 1, minWidth: 0 }}>
          {activeTab === "general" && (
            <Stack spacing={5} className="motion-fade-in">
              {/* Profile Section */}
              <Box>
                <Box
                  sx={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    mb: 2,
                  }}
                >
                  <Typography component="h2" variant="h6" fontWeight={600}>
                    {t("profile")}
                  </Typography>
                  {!isEditingProfile && (
                    <Button
                      variant="outlined"
                      size="small"
                      startIcon={<EditOutlinedIcon />}
                      onClick={handleStartEditProfile}
                      sx={{
                        textTransform: "none",
                        borderRadius: 2,
                        minHeight: 36,
                        borderColor: paletteTokens.divider,
                        color: paletteTokens.textPrimary,
                        "&:hover": {
                          borderColor: paletteTokens.controlBorder,
                          bgcolor: "rgba(255, 255, 255, 0.04)",
                        },
                      }}
                    >
                      {t("edit")}
                    </Button>
                  )}
                </Box>
                <Divider sx={{ borderColor: paletteTokens.divider }} />
                <Box sx={{ display: "flex", flexDirection: "column" }}>
                  {isEditingProfile ? (
                    <Box
                      component="form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSaveProfile();
                      }}
                      py={3}
                      sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}
                    >
                      <Box
                        sx={{
                          display: "flex",
                          flexDirection: { xs: "column", sm: "row" },
                          gap: { xs: 1, sm: 4 },
                          alignItems: { sm: "center" },
                        }}
                      >
                        <Typography
                          variant="body2"
                          width={{ xs: "100%", sm: "160px" }}
                          color={grey[500]}
                        >
                          {t("first_name")}
                        </Typography>
                        <TextField
                          size="small"
                          value={editFirstName}
                          onChange={(e) => setEditFirstName(e.target.value)}
                          inputProps={{
                            maxLength: 30,
                            "aria-label": t("first_name"),
                          }}
                          sx={{
                            maxWidth: 320,
                            width: "100%",
                            bgcolor: "rgba(255, 255, 255, 0.04)",
                            borderRadius: 1.5,
                          }}
                        />
                      </Box>
                      <Box
                        sx={{
                          display: "flex",
                          flexDirection: { xs: "column", sm: "row" },
                          gap: { xs: 1, sm: 4 },
                          alignItems: { sm: "center" },
                        }}
                      >
                        <Typography
                          variant="body2"
                          width={{ xs: "100%", sm: "160px" }}
                          color={grey[500]}
                        >
                          {t("last_name")}
                        </Typography>
                        <TextField
                          size="small"
                          value={editLastName}
                          onChange={(e) => setEditLastName(e.target.value)}
                          inputProps={{
                            maxLength: 30,
                            "aria-label": t("last_name"),
                          }}
                          sx={{
                            maxWidth: 320,
                            width: "100%",
                            bgcolor: "rgba(255, 255, 255, 0.04)",
                            borderRadius: 1.5,
                          }}
                        />
                      </Box>
                      <Box
                        sx={{
                          display: "flex",
                          flexDirection: { xs: "column", sm: "row" },
                          gap: { xs: 1, sm: 4 },
                          alignItems: { sm: "center" },
                        }}
                      >
                        <Typography
                          variant="body2"
                          width={{ xs: "100%", sm: "160px" }}
                          color={grey[500]}
                        >
                          {t("email_address")}
                        </Typography>
                        <Typography variant="body1" fontWeight={500} color={grey[400]}>
                          {email}
                        </Typography>
                      </Box>
                      <Box sx={{ display: "flex", gap: 1.5, mt: 1 }}>
                        <Button
                          variant="outlined"
                          size="small"
                          onClick={handleCancelEditProfile}
                          disabled={isSavingProfile}
                          sx={{
                            textTransform: "none",
                            borderRadius: 2,
                            minHeight: 36,
                            borderColor: paletteTokens.divider,
                            color: paletteTokens.textSecondary,
                            "&:hover": {
                              borderColor: paletteTokens.controlBorder,
                              bgcolor: "rgba(255, 255, 255, 0.04)",
                            },
                          }}
                        >
                          {t("cancel")}
                        </Button>
                        <Button
                          variant="outlined"
                          type="submit"
                          size="small"
                          disabled={isSavingProfile}
                          sx={{
                            textTransform: "none",
                            borderRadius: 2,
                            minHeight: 36,
                            borderColor: paletteTokens.primary,
                            color: paletteTokens.primary,
                            fontWeight: 600,
                            "&:hover": {
                              borderColor: paletteTokens.primary,
                              bgcolor: paletteTokens.tint.primary12,
                            },
                          }}
                        >
                          {isSavingProfile ? <CircularProgress size={20} /> : t("save")}
                        </Button>
                      </Box>
                    </Box>
                  ) : (
                    <>
                      <Box
                        py={3}
                        sx={{
                          display: "flex",
                          flexDirection: { xs: "column", sm: "row" },
                          gap: { xs: 1, sm: 10 },
                        }}
                      >
                        <Typography
                          variant="body2"
                          width={{ xs: "100%", sm: "180px" }}
                          color={grey[500]}
                        >
                          {t("full_name")}
                        </Typography>
                        <Typography variant="body1" fontWeight={500}>
                          {fullName}
                        </Typography>
                      </Box>
                      <Divider sx={{ borderColor: paletteTokens.divider }} />
                      <Box
                        py={3}
                        sx={{
                          display: "flex",
                          flexDirection: { xs: "column", sm: "row" },
                          gap: { xs: 1, sm: 10 },
                        }}
                      >
                        <Typography
                          variant="body2"
                          width={{ xs: "100%", sm: "180px" }}
                          color={grey[500]}
                        >
                          {t("email_address")}
                        </Typography>
                        <Typography variant="body1" fontWeight={500}>
                          {email}
                        </Typography>
                      </Box>
                    </>
                  )}
                </Box>
              </Box>

              <AccountDataSettings />
              {/* Options Section */}
              <Box>
                <Typography component="h2" variant="h6" mb={2} fontWeight={600}>
                  {t("options")}
                </Typography>
                <Divider sx={{ borderColor: paletteTokens.divider }} />
                <Box sx={{ display: "flex", flexDirection: "column" }}>
                  <Box
                    py={3}
                    sx={{
                      display: "flex",
                      flexDirection: { xs: "column", sm: "row" },
                      gap: { xs: 2, sm: 10 },
                    }}
                  >
                    <Typography
                      variant="body2"
                      width={{ xs: "100%", sm: "180px" }}
                      color={grey[500]}
                      pt={1}
                    >
                      {t("first_of_the_month")}
                    </Typography>
                    <Stack gap={1}>
                      <LocalizationProvider
                        dateAdapter={AdapterDayjs}
                        adapterLocale={language}
                      >
                        <DatePicker
                          views={["day"]}
                          disabled={savingCycle}
                          shouldDisableDate={value => value.date() > 28}
                          format="DD"
                          value={firstDayOfMonth}
                          onChange={handleFirstDayChange}
                          slotProps={{
                            textField: {
                              size: "small",
                              inputProps: {
                                "aria-label": t("first_of_the_month"),
                              },
                              sx: {
                                width: "180px",
                                bgcolor: "rgba(255, 255, 255, 0.04)",
                                borderRadius: 1.5,
                              },
                            },
                          }}
                        />
                      </LocalizationProvider>
                      <Button variant="outlined" disabled={savingCycle || firstDayOfMonth.date() > 28 || firstDayOfMonth.date() === profile.monthly_cycle_start_day} onClick={() => void handleSaveCycle()}>{t("save_cycle")}</Button>
                      <Typography variant="caption" color={grey[500]}>
                        {t("first_of_the_month_desc")}
                      </Typography>
                    </Stack>
                  </Box>
                </Box>
              </Box>
            </Stack>
          )}

          {activeTab === "labels" && (
            <Box className="motion-fade-in">
              <Box
                sx={{
                  display: "flex",
                  alignItems: { xs: "flex-start", sm: "center" },
                  justifyContent: "space-between",
                  flexDirection: { xs: "column", sm: "row" },
                  gap: 2,
                  mb: 2,
                }}
              >
                <Box>
                  <Typography component="h2" variant="h6" fontWeight={600}>
                    {t("labels_management")}
                  </Typography>
                  <Typography variant="body2" color={grey[500]}>
                    {t("labels_desc")}
                  </Typography>
                </Box>
                <Button
                  variant="contained"
                  color="primary"
                  startIcon={<AddIcon />}
                  onClick={() => setSearchParams({ label: "1" })}
                  sx={{
                    borderRadius: 2,
                    px: 2.5,
                    py: 1,
                    textTransform: "none",
                    fontWeight: 600,
                    backgroundColor: paletteTokens.primary,
                    color: paletteTokens.primaryContrastText,
                    "&:hover": { backgroundColor: paletteTokens.primaryHover },
                  }}
                >
                  {t("add_new_label")}
                </Button>
              </Box>

              <Divider sx={{ borderColor: paletteTokens.divider, mb: 3 }} />

              {isLoadingLabels ? (
                <Box
                  sx={{
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    py: 6,
                  }}
                >
                  <CircularProgress size={32} color="primary" />
                </Box>
              ) : !labels || labels.length === 0 ? (
                <Box
                  sx={{
                    textAlign: "center",
                    py: 8,
                    px: 3,
                    borderRadius: 3,
                    bgcolor: "rgba(255, 255, 255, 0.02)",
                    border: "1px dashed rgba(255, 255, 255, 0.1)",
                  }}
                >
                  <LocalOfferIcon sx={{ fontSize: 40, color: grey[600], mb: 1.5 }} />
                  <Typography variant="body1" color={grey[400]} mb={2}>
                    {t("no_labels")}
                  </Typography>
                  <Button
                    variant="outlined"
                    color="primary"
                    startIcon={<AddIcon />}
                    onClick={() => setSearchParams({ label: "1" })}
                    sx={{ textTransform: "none", borderRadius: 2 }}
                  >
                    {t("add_new_label")}
                  </Button>
                </Box>
              ) : (
                <Stack spacing={1.5}>
                  {labels.map((item, index) => (
                    <Box
                      key={item.id}
                      className={`motion-slide-up stagger-${(index % 4) + 1} interactive-card`}
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        p: 2,
                        borderRadius: 2,
                        bgcolor: paletteTokens.bgCard,
                        border: `1px solid ${paletteTokens.divider}`,
                        transition: "all 0.2s ease",
                        "&:hover": {
                          borderColor: paletteTokens.controlBorder,
                          bgcolor: "rgba(255, 255, 255, 0.04)",
                        },
                      }}
                    >
                      <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                        <Box
                          sx={{
                            width: 10,
                            height: 10,
                            borderRadius: "50%",
                            bgcolor: item.color || paletteTokens.controlBorder,
                            flexShrink: 0,
                          }}
                        />
                        <Typography variant="body1" fontWeight={500} color="text.primary">
                          {item.name}
                        </Typography>
                        <Chip
                          label={item.color}
                          size="small"
                          sx={{
                            height: 22,
                            fontSize: "11px",
                            bgcolor: "rgba(255, 255, 255, 0.05)",
                            color: paletteTokens.textSecondary,
                            border: `1px solid ${paletteTokens.divider}`,
                            fontFamily: "monospace",
                          }}
                        />
                      </Box>
                      <Tooltip title={t("delete_label")}>
                        <IconButton
                          size="small"
                          onClick={() => setDeleteLabelTarget({ id: item.id, name: item.name })}
                          disabled={isDeleting}
                          aria-label={`${t("delete_label")}: ${item.name}`}
                          sx={{
                            color: grey[500],
                            "&:hover": {
                              color: paletteTokens.error,
                              bgcolor: paletteTokens.tint.error12,
                            },
                          }}
                        >
                          <DeleteOutlineIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  ))}
                </Stack>
              )}
            </Box>
          )}
        </Container>
      </Box>

      {/* Modal for adding a new label */}
      <AddLabel />

      <Dialog
        open={!!deleteLabelTarget}
        onClose={() => !isDeleting && setDeleteLabelTarget(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>{t("delete_label")}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            {t("delete_label")}: <strong>{deleteLabelTarget?.name}</strong>?
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteLabelTarget(null)} disabled={isDeleting}>
            {t("cancel")}
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={isDeleting}
            onClick={() => {
              if (!deleteLabelTarget) return;
              deleteLabelMutate(deleteLabelTarget.id, {
                onSettled: () => setDeleteLabelTarget(null),
              });
            }}
          >
            {isDeleting ? <CircularProgress size={18} color="inherit" /> : t("delete")}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export default Settings;
