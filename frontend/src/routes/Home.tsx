import AddIcon from "@mui/icons-material/Add";
import FileUploadIcon from "@mui/icons-material/FileUpload";
import { Box, Button, Grid, Skeleton, Stack, Typography } from "@mui/material";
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

const QUERY_LIMIT = 10;
function Home() {
  const { t } = useLanguage();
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
        <Typography component="h1" variant="h4" fontWeight={600}>
          {t("dashboard_title")}
        </Typography>
        <Stack direction="row" flexWrap="wrap" useFlexGap gap={1} sx={{ mt: { xs: 2, md: 0 } }}>
          <Button variant="outlined" startIcon={<FileUploadIcon />} onClick={() => openDialog("invoice")}>
            {t("import_invoice")}
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => openDialog("transaction")}>
            {t(showOpeningBalance ? "first_transaction" : "new_transaction")}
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
        <DashboardBudgetSummary />
        <Grid item xs={12} lg={6} className="motion-slide-up stagger-5">
          <CurrentMonthChart />
        </Grid>
        <Grid item xs={12} lg={6} className="motion-slide-up stagger-5">
          <ProfileChart />
        </Grid>
        <Grid item xs={12} className="motion-slide-up stagger-6">
          <Box height={"auto"}>
            <Typography component="h2" variant="h6" mb={1} mt={2}>
              {t("latest_transactions")}
            </Typography>
            {isTransactionsPending && <Skeleton variant="rounded" height={92} />}
            {isTransactionsError && <Typography color="error">{t("unable_to_load_data")}</Typography>}
            {transactions && (transactions.length > 0 ? (
              <>
                <LatestTransactions data={transactions} headOnly />
                <Button component={Link} to="/transactions" variant="outlined" sx={{ mt: 2 }}>
                  {t("show_more")}
                </Button>
              </>
            ) : (
              <Typography color="text.secondary">{t("transaction_empty")}</Typography>
            ))}
          </Box>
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
