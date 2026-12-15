import { Box, MenuItem, TextField, Typography } from '@mui/material';
import { useFinance } from '../context/FinanceContext';
import { useLanguage } from '../context/LanguageContext';
import { useSnackbar } from 'notistack';
import { useNavigate } from 'react-router-dom';
import { formatValue } from '../utils/utils';

export default function WalletSelector() {
  const { wallets, walletId, selectWallet } = useFinance();
  const { t } = useLanguage();
  const { enqueueSnackbar } = useSnackbar();
  const navigate = useNavigate();
  return <Box sx={{ mb: 3, display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center', '@media print': { display: 'none' } }}>
    <TextField select size="small" label={t('active_wallet')} value={walletId} sx={{ minWidth: 220, width: { xs: '100%', sm: 240 }, maxWidth: '100%' }}
      SelectProps={{ renderValue: value => wallets.find(wallet => wallet.id === value)?.name }}
      onChange={event => {
        if (event.target.value === 'manage') {
          navigate('/settings?tab=wallets');
          return;
        }
        void selectWallet(Number(event.target.value)).catch(() => enqueueSnackbar(t('operation_failed'), { variant: 'error' }));
      }}>
      {wallets.map(wallet => (
        <MenuItem key={wallet.id} value={wallet.id} sx={{ gap: 2, justifyContent: 'space-between' }}>
          <Typography variant="body2" noWrap>{wallet.name}</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
            {wallet.wallet_type === 'CREDIT' && `${t('credit_available')} · `}{formatValue(wallet.current_amount)}
          </Typography>
        </MenuItem>
      ))}
      <MenuItem value="manage" sx={{ borderTop: 1, borderColor: 'divider', color: 'primary.main' }}>
        {t('manage_wallet_settings')}
      </MenuItem>
    </TextField>
    <Typography variant="caption" color="text.secondary" sx={{ maxWidth: 520 }}>{t('wallet_scope_hint')}</Typography>
  </Box>;
}
