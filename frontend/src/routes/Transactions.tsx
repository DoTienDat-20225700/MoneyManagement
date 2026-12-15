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

function Transactions() {
  const { t } = useLanguage();
  const { getTransactions } = useTransactions();
  const [searchParams, setSearchParams] = useSearchParams();
  const showTransfers = searchParams.get("tab") === "transfers";
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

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
    queryKey: ["transactions", debouncedSearch],
    enabled: !showTransfers,
    queryFn: () =>
      getTransactions({ search: debouncedSearch }) as Promise<Transaction[]>,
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
      }} aria-label={t('transactions')} sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}>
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
        </Box>

        {isError && (
          <Alert severity="error" sx={{ mb: 2 }} action={
            <Button color="inherit" size="small" onClick={() => void refetch()}>{t("retry_load")}</Button>
          }>
            {t("unable_to_load_data")}
          </Alert>
        )}

        {!isError && <LatestTransactions key={debouncedSearch} data={transactions ?? []} headOnly={false} loading={isLoading}
          emptyMessage={t(debouncedSearch.trim() ? "transaction_search_empty" : "transaction_empty")} />}
      </Box>}
      <AddTransaction />
      <AddLabel />
    </>
  );
}

export default Transactions;
