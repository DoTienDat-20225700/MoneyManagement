import { useState } from 'react';
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography, useMediaQuery, useTheme } from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useSnackbar } from 'notistack';
import { Link } from 'react-router-dom';
import { useFinance } from '../../context/FinanceContext';
import { useLanguage } from '../../context/LanguageContext';
import useAxiosPrivate from '../../hooks/useAxiosPrivate';
import { formatCurrency, parseCurrencyInput } from '../../utils/utils';

export default function TransferMoney() {
  const { wallets, walletId } = useFinance();
  const { language, t } = useLanguage();
  const api = useAxiosPrivate();
  const client = useQueryClient();
  const { enqueueSnackbar } = useSnackbar();
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState<number | ''>('');
  const [to, setTo] = useState<number | ''>('');
  const [amount, setAmount] = useState('');
  const [fee, setFee] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sources = wallets.filter(wallet => wallet.wallet_type !== 'CREDIT');

  if (wallets.length < 2 || sources.length === 0) {
    return <Button component={Link} to="/settings?tab=wallets" size="small">{t('add_wallet')}</Button>;
  }

  const amountValue = parseCurrencyInput(amount);
  const feeValue = fee === '' ? '0' : parseCurrencyInput(fee);
  const moneyPattern = /^\d{1,13}(?:\.\d{1,2})?$/;
  const moneyValid = moneyPattern.test(amountValue) && Number(amountValue) > 0 && moneyPattern.test(feeValue);
  const destination = wallets.find(wallet => wallet.id === to && wallet.id !== from);
  const canSubmit = moneyValid && sources.some(wallet => wallet.id === from) && destination !== undefined;
  const isCardPayment = destination?.wallet_type === 'CREDIT';
  const amountInCents = Math.round(Number(amountValue) * 100);
  const totalInCents = amountInCents + Math.round(Number(feeValue) * 100);
  const formatAmount = new Intl.NumberFormat(language === 'vi' ? 'vi-VN' : 'en-US', { maximumFractionDigits: 2 });

  function start() {
    setFrom(sources.find(wallet => wallet.id === walletId)?.id ?? sources[0].id);
    setTo('');
    setAmount('');
    setFee('');
    setError('');
    setOpen(true);
  }

  async function submit() {
    if (busy || !canSubmit) return;
    setBusy(true);
    setError('');
    try {
      if (isCardPayment && Number(feeValue) === 0) {
        await api.post('/credit-cards/pay/', { from_wallet_id: from, credit_wallet_id: to, amount: amountValue });
      } else {
        await api.post('/transfers/', { from_wallet_id: from, to_wallet_id: to, amount: amountValue, fee: feeValue });
      }
      await client.invalidateQueries({ predicate: query => query.queryKey[0] !== 'account_profile' });
      setOpen(false);
      enqueueSnackbar(t(isCardPayment ? 'credit_pay_success' : 'transfer_success'), { variant: 'success' });
    } catch (error) {
      const data = isAxiosError(error) ? error.response?.data : null;
      const message = data?.message || data?.detail || Object.values(data || {}).flat()[0];
      setError(typeof message === 'string' ? message : t('operation_failed'));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Button variant="outlined" size="small" startIcon={<SwapHorizIcon />} onClick={start}>{t('wallet_transfer')}</Button>
    <Dialog open={open} onClose={() => !busy && setOpen(false)} fullWidth fullScreen={fullScreen} maxWidth="xs" aria-labelledby="transfer-title">
      <DialogTitle id="transfer-title">{t(isCardPayment ? 'credit_pay' : 'wallet_transfer')}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} pt={1}>
          <TextField select label={t('from_wallet')} value={from} disabled={busy} onChange={event => {
            const nextFrom = Number(event.target.value);
            setFrom(nextFrom);
            if (to === nextFrom) setTo('');
          }}>
            {sources.map(wallet => <MenuItem key={wallet.id} value={wallet.id}>{wallet.name}</MenuItem>)}
          </TextField>
          <TextField select label={t('to_wallet')} value={to} disabled={busy} onChange={event => setTo(Number(event.target.value))}>
            {wallets.filter(wallet => wallet.id !== from).map(wallet => <MenuItem key={wallet.id} value={wallet.id}>{wallet.name}</MenuItem>)}
          </TextField>
          <TextField label={t('amount')} value={amount} inputProps={{ inputMode: 'decimal' }} disabled={busy}
            onChange={event => setAmount(formatCurrency(event.target.value))} />
          <TextField label={t('transfer_fee')} value={fee} placeholder="0" inputProps={{ inputMode: 'decimal' }} disabled={busy}
            onChange={event => setFee(formatCurrency(event.target.value))} />
          {canSubmit && <Stack spacing={0.5} sx={{ p: 1.5, bgcolor: 'action.hover', borderRadius: 1 }}>
            <Stack direction="row" justifyContent="space-between" gap={1}>
              <Typography variant="body2">{t('transfer_total_debit')}</Typography>
              <Typography variant="body2" fontWeight={700}>{formatAmount.format(totalInCents / 100)} đ</Typography>
            </Stack>
            <Stack direction="row" justifyContent="space-between" gap={1}>
              <Typography variant="body2">{t('transfer_net_received')}</Typography>
              <Typography variant="body2">{formatAmount.format(amountInCents / 100)} đ</Typography>
            </Stack>
          </Stack>}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={() => setOpen(false)}>{t('cancel')}</Button>
        <Button variant="contained" disabled={busy || !canSubmit} onClick={() => void submit()}>
          {t(isCardPayment ? 'credit_pay' : 'confirm_transfer')}
        </Button>
      </DialogActions>
    </Dialog>
  </>;
}
