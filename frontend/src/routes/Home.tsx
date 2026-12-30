import AddIcon from "@mui/icons-material/Add";
import FileUploadIcon from "@mui/icons-material/FileUpload";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import { Box, Button, Grid, Paper, Skeleton, Stack, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import LatestTransactions from "../components/LatestTransactions";
import CurrentMonthChart from "../components/charts/CurrentMonthChart";
import ProfileChart from "../components/charts/ProfileChart";
import WalletGridRow from "../components/dashboard/WalletGridRow";
import DashboardBudgetSummary from "../components/dashboard/DashboardBudgetSummary";
import EditBalanceForm from "../components/forms/EditBalanceForm";
import AddLabel from "../components/modals/AddLabel";
import AddTransaction from "../components/modals/AddTransaction";
import ImportInvoice from "../components/modals/ImportInvoices";
import { useTransactions } from "../hooks/api/useTransactions";
import { useWallet } from "../hooks/api/useWallet";
import { useLanguage } from "../context/LanguageContext";
import { Transaction } from "../models/Transaction";
import { useFinance } from "../context/FinanceContext";
import { currentCycle } from "../utils/cycles";
import TransferMoney from "../components/wallets/TransferMoney";
import { formatValue } from "../utils/utils";

const QUERY_LIMIT = 10;
function Home() {
  const { t, dateFormat } = useLanguage();
  const { profile, wallets, walletId } = useFinance();
  const { start, end } = currentCycle(profile.monthly_cycle_start_day);
  const { getTransactions } = useTransactions();
  const { getWallet } = useWallet();
  const [searchParams, setSearchParams] = useSearchParams();

  function openDialog(name: "balance" | "invoice" | "transaction") {
    setSearchParams((params) => {
      params.set(name, "1");
      return params;
    });
  }

  const { data: transactions, isPending: isTransactionsPending, isError: isTransactionsError } = useQuery({
    queryKey: ["transactions"],
    queryFn: () => getTransactions(QUERY_LIMIT) as Promise<Transaction[]>,
  });

  const {
    data: wallet,
    isPending,
    isError,
  } = useQuery({
    queryKey: ["wallet"],
    queryFn: () => getWallet(),
  });

  const showOpeningBalance = transactions?.length === 0 && wallet && Number(wallet.current_amount) === 0;

  return (
    <>
      <Box
        sx={{
          display: "flex",
          flexDirection: {
            xs: "column",
            md: "row",
          },
          justifyContent: "space-between",
          alignItems: {
            xs: "start",
            md: "center",
          },
        }}
      >
        <Box>
          <Typography component="h1" variant="h4" fontWeight={700} sx={{ letterSpacing: "-0.04em" }}>
            {t("dashboard_title")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {start.format(dateFormat)} – {end.format(dateFormat)}
          </Typography>
        </Box>
        <Stack direction="row" flexWrap="wrap" useFlexGap gap={1} sx={{ mt: { xs: 2, md: 0 } }}>
          <TransferMoney />
          <Button variant="outlined" startIcon={<FileUploadIcon />} onClick={() => openDialog("invoice")}>
            {t("import_invoice")}
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => openDialog("transaction")}>
            {t("new_transaction")}
          </Button>
        </Stack>
      </Box>
      <Grid mt={2} container spacing={2} alignItems={"stretch"}>
        {showOpeningBalance && (
          <Grid item xs={12}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
              <Typography variant="body2" color="text.secondary">{t("opening_balance_guide")}</Typography>
              <Button variant="outlined" onClick={() => openDialog("balance")}>{t("enter_opening_balance")}</Button>
            </Stack>
          </Grid>
        )}
        <WalletGridRow
          onEditBalance={() => openDialog("balance")}
          wallet={wallet}
          isPending={isPending}
          isError={isError}
        />
        <Grid item xs={12} lg={8} className="motion-slide-up stagger-4">
          <Stack gap={2}>
            <CurrentMonthChart />
            <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 }, minWidth: 0 }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1} mb={1.5}>
                <Typography component="h2" fontWeight={700}>{t("latest_transactions")}</Typography>
                <Button component={Link} to="/transactions" size="small">{t("show_more")}</Button>
              </Stack>
              {isTransactionsPending && <Skeleton variant="rounded" height={92} />}
              {isTransactionsError && <Typography color="error">{t("unable_to_load_data")}</Typography>}
              {transactions && (transactions.length > 0 ? (
                <LatestTransactions data={transactions} headOnly />
              ) : (
                <Stack alignItems="center" textAlign="center" spacing={1.5} py={3}>
                  <ReceiptLongOutlinedIcon color="primary" sx={{ fontSize: 48 }} />
                  <Typography color="text.secondary">{t("transaction_empty")}</Typography>
                  <Button variant="contained" startIcon={<AddIcon />} onClick={() => openDialog("transaction")}>
                    {t("first_transaction")}
                  </Button>
                </Stack>
              ))}
            </Paper>
          </Stack>
        </Grid>
        <Grid item xs={12} lg={4} className="motion-slide-up stagger-5">
          <Stack gap={2}>
            <DashboardBudgetSummary />
            <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 } }}>
              <Stack direction="row" useFlexGap flexWrap="wrap" alignItems="center" justifyContent="space-between" mb={1}>
                <Typography component="h2" fontWeight={700}>{t("wallet_settings")}</Typography>
                <Button component={Link} to="/settings?tab=wallets" size="small">{t("manage_wallet_settings")}</Button>
              </Stack>
              <Stack component="ul" spacing={1.25} sx={{ m: 0, p: 0, listStyle: "none" }}>
                {wallets.map(item => (
                  <Stack component="li" key={item.id} direction="row" useFlexGap flexWrap="wrap" justifyContent="space-between" gap={0.75}>
                    <Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
                      <Typography variant="body2" fontWeight={600}>{item.name}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {t(item.wallet_type === "CREDIT" ? "credit_available" : item.wallet_type === "SAVINGS" ? "wallet_savings" : "wallet_regular")}
                        {item.id === walletId && ` · ${t("active_wallet")}`}
                      </Typography>
                    </Box>
                    <Typography variant="body2" fontWeight={600}>{formatValue(item.current_amount)}</Typography>
                  </Stack>
                ))}
              </Stack>
            </Paper>
            <ProfileChart />
          </Stack>
        </Grid>
      </Grid>

      {wallet && searchParams.has("balance") && (
        <EditBalanceForm wallet={wallet} onClose={() => setSearchParams((params) => {
          params.delete("balance");
          return params;
        })} />
      )}
      <ImportInvoice />
      <AddTransaction />
      <AddLabel />
    </>
  );
}

export default Home;
