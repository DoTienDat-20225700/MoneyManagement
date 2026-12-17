import { useState, useEffect } from "react";
import AddIcon from "@mui/icons-material/Add";
import SearchIcon from "@mui/icons-material/Search";
import ClearIcon from "@mui/icons-material/Clear";
import {
  Box,
  Button,
  Stack,
  Tab,
  Tabs,
  CircularProgress,
  IconButton,
  InputAdornment,
  MenuItem,
  TextField,
  Typography,
  Alert,
} from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import AddTransaction from "../components/modals/AddTransaction";
import AddLabel from "../components/modals/AddLabel";
import LatestTransactions from "../components/LatestTransactions";
import { useTransactions } from "../hooks/api/useTransactions";
import { useLanguage } from "../context/LanguageContext";
import { Transaction } from "../models/Transaction";
import { paletteTokens } from "../theme";
import TransferHistory from "../components/wallets/TransferHistory";
import { TypeOption } from "../enums/Enums";
import { typeOptionMask } from "../models/Transaction";
import { useLabels } from "../hooks/api/useLabels";

function Transactions() {
  const { t, language } = useLanguage();
  const { getTransactions } = useTransactions();
  const { getLabels } = useLabels();
  const [searchParams, setSearchParams] = useSearchParams();
  const showTransfers = searchParams.get("tab") === "transfers";
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [type, setType] = useState<TypeOption | "">("");
  const [labelId, setLabelId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const invalidRange = Boolean(from || to) && (!from || !to || from > to);
  const labels = useQuery({ queryKey: ["labels"], queryFn: getLabels, enabled: !showTransfers });

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  const {
    data: transactions,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["transactions", debouncedSearch, type, labelId, from, to],
    enabled: !showTransfers && !invalidRange,
    queryFn: () =>
      getTransactions({
        search: debouncedSearch, type: type || undefined, labelId,
        startDate: from ? new Date(`${from}T00:00:00`) : undefined,
        endDate: to ? new Date(`${to}T00:00:00`) : undefined,
      }) as Promise<Transaction[]>,
  });

  return (
    <>
      <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "flex-start", sm: "center" }}
        justifyContent="space-between" spacing={2} mb={3}>
        <Typography component="h1" variant="h4" fontWeight={600}>{t("transactions")}</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setSearchParams((params) => {
          params.set("transaction", "1");
          return params;
        })}>
          {t("new_transaction")}
        </Button>
      </Stack>
      <Tabs value={showTransfers ? 'transfers' : 'transactions'} onChange={(_, tab: string) => {
        setSearchParams(params => {
          if (tab === 'transfers') params.set('tab', tab);
          else params.delete('tab');
          return params;
        });
      }} aria-label={t('transactions')} sx={{ mb: 2, borderBottom: 1, borderColor: 'divider', '& .MuiTab-root': { textTransform: 'none', fontWeight: 600 } }}>
        <Tab value="transactions" label={t('transactions')} id="transactions-tab" aria-controls="transactions-panel" />
        <Tab value="transfers" label={t('transfer_tab')} id="transfers-tab" aria-controls="transfers-panel" />
      </Tabs>
      {showTransfers ? <Box role="tabpanel" id="transfers-panel" aria-labelledby="transfers-tab">
        <TransferHistory />
      </Box> : <Box role="tabpanel" id="transactions-panel" aria-labelledby="transactions-tab" className="motion-slide-up stagger-1">
        <Box component="form" onSubmit={(e) => e.preventDefault()} sx={{ mb: 2 }}>
          <TextField
            fullWidth
            inputProps={{ "aria-label": t("find_transaction") }}
            variant="outlined"
            size="medium"
            placeholder={t("find_transaction")}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            InputProps={{
              style: { fontSize: "14px", height: "40px" },
              startAdornment: (
                <InputAdornment position="start" sx={{ color: paletteTokens.textSecondary }}>
                  <SearchIcon />
                </InputAdornment>
              ),
              endAdornment: (
                <>
                  {isLoading && <CircularProgress size={18} sx={{ mr: 1 }} />}
                  {searchTerm && (
                    <InputAdornment position="end">
                      <IconButton
                        size="small"
                        onClick={() => setSearchTerm("")}
                        aria-label={t("clear_transaction_search")}
                        edge="end"
                      >
                        <ClearIcon fontSize="small" />
                      </IconButton>
                    </InputAdornment>
                  )}
                </>
              ),
            }}
          />
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(4, minmax(0, 1fr))" }, gap: 1.5, mt: 1.5 }}>
            <TextField select size="small" label={t("type")} value={type} onChange={event => setType(event.target.value as TypeOption | "")}>
              <MenuItem value="">{t("type_all")}</MenuItem>
              {Object.values(TypeOption).map(value => <MenuItem key={value} value={value}>{typeOptionMask(value, language)}</MenuItem>)}
            </TextField>
            <TextField select size="small" label={t("col_label")} value={labelId}
              disabled={labels.isPending || labels.isError} onChange={event => setLabelId(event.target.value)}>
              <MenuItem value="">{t("all_categories")}</MenuItem>
              {labels.data?.map(label => <MenuItem key={label.id} value={String(label.id)}>{label.name}</MenuItem>)}
            </TextField>
            <TextField size="small" type="date" label={t("transaction_date_from")} value={from}
              InputLabelProps={{ shrink: true }} onChange={event => setFrom(event.target.value)} />
            <TextField size="small" type="date" label={t("transaction_date_to")} value={to}
              InputLabelProps={{ shrink: true }} onChange={event => setTo(event.target.value)} />
          </Box>
          {invalidRange && <Alert severity="info" sx={{ mt: 1 }}>{t("transaction_filter_date_range")}</Alert>}
          {labels.isError && <Alert severity="error" sx={{ mt: 1 }} action={<Button onClick={() => void labels.refetch()}>{t("retry_load")}</Button>}>
            {t("unable_to_load_data")}
          </Alert>}
          {(searchTerm || type || labelId || from || to) && (
            <Button sx={{ mt: 1 }} onClick={() => { setSearchTerm(""); setDebouncedSearch(""); setType(""); setLabelId(""); setFrom(""); setTo(""); }}>
              {t("transaction_filter_clear")}
            </Button>
          )}
        </Box>

        {isError && (
          <Alert severity="error" sx={{ mb: 2 }} action={
            <Button color="inherit" size="small" onClick={() => void refetch()}>{t("retry_load")}</Button>
          }>
            {t("unable_to_load_data")}
          </Alert>
        )}

        {!isError && !invalidRange && <LatestTransactions key={JSON.stringify([debouncedSearch, type, labelId, from, to])}
          data={transactions ?? []} headOnly={false} loading={isLoading}
          emptyMessage={t(debouncedSearch.trim() || type || labelId || from ? "transaction_search_empty" : "transaction_empty")} />}
      </Box>}
      <AddTransaction />
      <AddLabel />
    </>
  );
}

export default Transactions;
