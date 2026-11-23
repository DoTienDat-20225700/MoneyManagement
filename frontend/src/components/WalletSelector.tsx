import { Box, MenuItem, TextField, Typography } from '@mui/material';
import { useFinance } from '../context/FinanceContext';
import { useLanguage } from '../context/LanguageContext';
import { useSnackbar } from 'notistack';

export default function WalletSelector() {
  const { wallets, walletId, selectWallet } = useFinance();
  const { t } = useLanguage();
  const { enqueueSnackbar } = useSnackbar();
  return <Box sx={{ mb: 3, display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center', '@media print': { display: 'none' } }}>
    <TextField select size="small" label={t('active_wallet')} value={walletId} sx={{ minWidth: 220, width: { xs: '100%', sm: 240 }, maxWidth: '100%' }}
      onChange={event => { void selectWallet(Number(event.target.value)).catch(() => enqueueSnackbar(t('operation_failed'), { variant: 'error' })); }}>
      {wallets.map(wallet => <MenuItem key={wallet.id} value={wallet.id}>{wallet.name}</MenuItem>)}
    </TextField>
    <Typography variant="caption" color="text.secondary" sx={{ maxWidth: 520 }}>{t('wallet_scope_hint')}</Typography>
  </Box>;
}
