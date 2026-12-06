import { useState } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Grid, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSnackbar } from 'notistack';
import dayjs from 'dayjs';
import { useFinance } from '../context/FinanceContext';
import { useLanguage } from '../context/LanguageContext';
import useAxiosPrivate from '../hooks/useAxiosPrivate';
import { Wallet } from '../models/Wallet';
import { formatValue, formatCurrency, parseCurrencyInput } from '../utils/utils';
import { paletteTokens } from '../theme';

interface CardSummary { wallet_id: number; payment_wallet_id: number | null; total_outstanding_debt: string; payment_due_date: string; }
interface Transfer { id: number; from_wallet_name: string; to_wallet_name: string; amount: string; fee: string; date: string; }

export default function Wallets() {
  const { wallets, walletId, selectWallet, reloadWallets } = useFinance();
  const { t } = useLanguage();
  const api = useAxiosPrivate();
  const client = useQueryClient();
  const { enqueueSnackbar } = useSnackbar();
  const [dialog, setDialog] = useState<'create' | 'rename' | 'delete' | 'transfer' | 'funding' | null>(null);
  const [target, setTarget] = useState<Wallet | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Wallet['wallet_type']>('REGULAR');
  const [amount, setAmount] = useState('');
  const [fee, setFee] = useState('0');
  const [statementDay, setStatementDay] = useState('20');
  const [dueDay, setDueDay] = useState('5');
  const [from, setFrom] = useState(walletId);
  const [to, setTo] = useState<number | ''>('');
  const [paymentWallet, setPaymentWallet] = useState<number | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cards = useQuery({ queryKey: ['credit_cards'], queryFn: async () => (await api.get<{ credit_cards: CardSummary[] }>('/credit-cards/')).data.credit_cards });
  const transfers = useQuery({ queryKey: ['transfers'], queryFn: async () => (await api.get<{ transfers: Transfer[] }>('/transfers/')).data.transfers });

  const transferSources = wallets.filter(w => w.wallet_type !== 'CREDIT');

  function open(next: typeof dialog, wallet?: Wallet) {
    const defaultFrom = transferSources.some(w => w.id === walletId)
      ? walletId
      : (transferSources[0]?.id ?? walletId);
    setPaymentWallet(wallet ? cards.data?.find(card => card.wallet_id === wallet.id)?.payment_wallet_id ?? '' : '');
    setTarget(wallet || null); setName(wallet?.name || ''); setKind('REGULAR');
    setAmount(''); setFee('0'); setFrom(defaultFrom); setTo(''); setError(''); setDialog(next);
  }
  const close = () => { if (!busy) { setDialog(null); setError(''); } };
  const amountValue = parseCurrencyInput(amount);
  const feeValue = parseCurrencyInput(fee) || '0';
  const moneyValid = /^\d+(?:\.\d{1,2})?$/.test(amountValue);
  async function submit() {
    setBusy(true); setError('');
    try {
      if (dialog === 'create') {
        if (kind === 'CREDIT') await api.post('/credit-cards/', { name, credit_limit: amountValue, statement_day: Number(statementDay), payment_due_day: Number(dueDay), payment_wallet_id: paymentWallet || null });
        else await api.post('/wallets/', { name, wallet_type: kind, current_amount: amountValue || '0' });
      } else if (dialog === 'funding' && target) {
        await api.patch('/credit-cards/', { wallet_id: target.id, payment_wallet_id: paymentWallet || null });
      } else if (dialog === 'rename' && target) await api.patch(`/wallets/${target.id}/`, { name });
      else if (dialog === 'delete' && target) await api.delete(`/wallets/${target.id}/`);
      else if (dialog === 'transfer') {
        const destination = wallets.find(w => w.id === to);
        if (destination?.wallet_type === 'CREDIT' && Number(feeValue) === 0) {
          await api.post('/credit-cards/pay/', { from_wallet_id: from, credit_wallet_id: to, amount: amountValue });
        } else await api.post('/transfers/', { from_wallet_id: from, to_wallet_id: to, amount: amountValue, fee: feeValue });
      }
      await reloadWallets();
      await client.invalidateQueries({ predicate: query => !['account_profile', 'wallets'].includes(String(query.queryKey[0])) });
      setDialog(null);
      enqueueSnackbar(t(dialog === 'transfer' ? 'transfer_success' : 'wallet_saved'), { variant: 'success' });
    } catch (err: any) {
      const data = err?.response?.data;
      const message = data?.message || data?.detail || Object.values(data || {}).flat()[0];
      setError(typeof message === 'string' ? message : t('operation_failed'));
    } finally { setBusy(false); }
  }
  const typeLabel = (type: Wallet['wallet_type']) => t(type === 'CREDIT' ? 'wallet_credit' : type === 'SAVINGS' ? 'wallet_savings' : 'wallet_regular');

  return <>
    <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" gap={2} mb={3}>
      <Typography component="h1" variant="h4" fontWeight={600}>{t('wallets')}</Typography>
      <Stack direction="row" spacing={1}>
        <Button variant="outlined" disabled={wallets.length < 2} onClick={() => open('transfer')}>{t('wallet_transfer')}</Button>
        <Button variant="contained" onClick={() => open('create')}>{t('add_wallet')}</Button>
      </Stack>
    </Stack>
    <Grid container spacing={2}>
      {wallets.map((wallet, index) => {
        const card = cards.data?.find(item => item.wallet_id === wallet.id);
        return <Grid item xs={12} md={6} lg={4} key={wallet.id}>
          <Box className={`motion-slide-up stagger-${(index % 4) + 1} interactive-card`} sx={{ p: 3, bgcolor: paletteTokens.bgCard, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
            <Stack direction="row" spacing={1} justifyContent="space-between"><Typography component="h2" variant="h6">{wallet.name}</Typography><Chip size="small" label={typeLabel(wallet.wallet_type)} /></Stack>
            <Typography color="text.secondary" variant="body2" mt={2}>{t(wallet.wallet_type === 'CREDIT' ? 'credit_available' : 'balance')}</Typography>
            <Typography variant="h5" my={1}>{formatValue(Number(wallet.current_amount))}</Typography>
            {card && <Typography variant="body2" mb={2}>{t('credit_debt')}: {formatValue(Number(card.total_outstanding_debt))} · {dayjs(card.payment_due_date).format('DD/MM/YYYY')}</Typography>}
            {card && <Typography variant="body2" color="text.secondary" mb={2}>
              {t('credit_payment_wallet')}: {transferSources.find(w => w.id === card.payment_wallet_id)?.name ?? t('credit_payment_unassigned')}
            </Typography>}
            <Stack direction="row" gap={1} flexWrap="wrap">
              <Button size="small" variant="outlined" disabled={wallet.id === walletId} onClick={() => void selectWallet(wallet.id)}>{t('use_wallet')}</Button>
              {card && <Button size="small" onClick={() => open('funding', wallet)}>{t('credit_choose_payment_wallet')}</Button>}
              <Button size="small" onClick={() => open('rename', wallet)}>{t('rename_wallet')}</Button>
              <Button size="small" color="error" onClick={() => open('delete', wallet)}>{t('delete_empty_wallet')}</Button>
            </Stack>
          </Box>
        </Grid>;
      })}
    </Grid>
    <Typography component="h2" variant="h6" mt={4} mb={2}>{t('transfer_history')}</Typography>
    {transfers.isError && <Alert severity="error">{t('unable_to_load_data')}</Alert>}
    {cards.isError && <Alert severity="error">{t('unable_to_load_data')}</Alert>}
    {!transfers.isLoading && !transfers.data?.length && <Typography color="text.secondary">{t('no_transfers')}</Typography>}
    <Stack spacing={1}>{transfers.data?.map((transfer, index) => <Box key={transfer.id} className={`motion-slide-up stagger-${(index % 4) + 1}`} sx={{ p: 2, bgcolor: paletteTokens.bgCard, borderRadius: 1 }}>
      <Typography>{transfer.from_wallet_name} → {transfer.to_wallet_name}: {formatValue(Number(transfer.amount))}</Typography>
      <Typography variant="caption" color="text.secondary">{dayjs(transfer.date).format('DD/MM/YYYY')} · {t('transfer_fee')}: {formatValue(Number(transfer.fee))}</Typography>
    </Box>)}</Stack>
    <Dialog open={dialog !== null} onClose={close} fullWidth maxWidth="sm">
      <DialogTitle>{t(dialog === 'transfer' ? 'wallet_transfer' : dialog === 'rename' ? 'rename_wallet' : dialog === 'delete' ? 'delete_empty_wallet' : dialog === 'funding' ? 'credit_choose_payment_wallet' : 'add_wallet')}</DialogTitle>
      <DialogContent><Stack spacing={2} pt={1}>
        {dialog === 'delete' ? <Alert severity="warning">{t('wallet_delete_confirm')} {target?.name}</Alert>
          : dialog === 'transfer' ? <>
            <TextField select label={t('from_wallet')} value={from} onChange={event => { setFrom(Number(event.target.value)); setTo(''); }} disabled={busy}>
              {wallets.filter(w => w.wallet_type !== 'CREDIT').map(w => <MenuItem key={w.id} value={w.id}>{w.name}</MenuItem>)}
            </TextField>
            <TextField select label={t('to_wallet')} value={to} onChange={event => setTo(Number(event.target.value))} disabled={busy}>
              {wallets.filter(w => w.id !== from).map(w => <MenuItem key={w.id} value={w.id}>{w.name}</MenuItem>)}
            </TextField>
            <TextField label={t('amount')} value={amount} onChange={event => setAmount(formatCurrency(event.target.value))} inputProps={{ inputMode: 'decimal' }} disabled={busy} />
            <TextField label={t('transfer_fee')} value={fee} onChange={event => setFee(formatCurrency(event.target.value))} inputProps={{ inputMode: 'decimal' }} disabled={busy} />
          </> : dialog !== 'funding' && <>
            <TextField label={t('wallet_name')} value={name} onChange={event => setName(event.target.value)} inputProps={{ maxLength: 60 }} disabled={busy} />
            {dialog === 'create' && <>
              <TextField select label={t('wallet_type')} value={kind} onChange={event => setKind(event.target.value as Wallet['wallet_type'])} disabled={busy}>
                {(['REGULAR', 'SAVINGS', 'CREDIT'] as const).map(type => <MenuItem key={type} value={type}>{typeLabel(type)}</MenuItem>)}
              </TextField>
              <TextField label={t(kind === 'CREDIT' ? 'credit_limit' : 'opening_balance')} value={amount} onChange={event => setAmount(formatCurrency(event.target.value))} inputProps={{ inputMode: 'decimal' }} disabled={busy} />
              {kind === 'CREDIT' && <>
                <Alert severity="info">{t('credit_hint')}</Alert>
                <TextField label={t('statement_day')} type="number" value={statementDay} onChange={event => setStatementDay(event.target.value)} inputProps={{ min: 1, max: 28 }} disabled={busy} />
                <TextField label={t('payment_due_day')} type="number" value={dueDay} onChange={event => setDueDay(event.target.value)} inputProps={{ min: 1, max: 28 }} disabled={busy} />
              </>}
            </>}
          </>}
        {(dialog === 'funding' || (dialog === 'create' && kind === 'CREDIT')) &&
          <TextField select label={t('credit_payment_wallet')} value={paymentWallet} disabled={busy}
            helperText={t('credit_payment_wallet_hint')}
            SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}
            onChange={event => setPaymentWallet(event.target.value === '' ? '' : Number(event.target.value))}>
            <MenuItem value="">{t('credit_payment_unassigned')}</MenuItem>
            {transferSources.map(w => <MenuItem key={w.id} value={w.id}>{w.name}</MenuItem>)}
          </TextField>}
        {error && <Alert severity="error">{error}</Alert>}
      </Stack></DialogContent>
      <DialogActions><Button disabled={busy} onClick={close}>{t('cancel')}</Button>
        <Button variant="contained" color={dialog === 'delete' ? 'error' : 'primary'} disabled={busy
          || ((dialog === 'rename' || dialog === 'create') && !name.trim())
          || (dialog === 'create' && ((!moneyValid && amount !== '') || (kind === 'CREDIT' && Number(amountValue) <= 0)))
          || (dialog === 'transfer' && (!to || from === to || !moneyValid || Number(amountValue) <= 0))} onClick={() => void submit()}>
          {t(dialog === 'transfer' ? 'confirm_transfer' : dialog === 'delete' ? 'delete_empty_wallet' : 'save_changes')}
        </Button>
      </DialogActions>
    </Dialog>
  </>;
}
