import { useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Menu, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSnackbar } from 'notistack';
import { isAxiosError } from 'axios';
import MoreHorizIcon from '@mui/icons-material/MoreHoriz';
import AddIcon from '@mui/icons-material/Add';
import dayjs from 'dayjs';
import { useFinance } from '../../context/FinanceContext';
import { useLanguage } from '../../context/LanguageContext';
import useAxiosPrivate from '../../hooks/useAxiosPrivate';
import { Wallet } from '../../models/Wallet';
import { formatValue, formatCurrency, parseCurrencyInput } from '../../utils/utils';
import { paletteTokens } from '../../theme';

interface CardSummary { wallet_id: number; payment_wallet_id: number | null; total_outstanding_debt: string; payment_due_date: string; }

export default function WalletSettings() {
  const { wallets, walletId, selectWallet } = useFinance();
  const { t } = useLanguage();
  const api = useAxiosPrivate();
  const client = useQueryClient();
  const { enqueueSnackbar } = useSnackbar();
  const [dialog, setDialog] = useState<'create' | 'rename' | 'delete' | 'funding' | null>(null);
  const [menu, setMenu] = useState<{ wallet: Wallet; anchor: HTMLElement } | null>(null);
  const [target, setTarget] = useState<Wallet | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Wallet['wallet_type']>('REGULAR');
  const [amount, setAmount] = useState('');
  const [statementDay, setStatementDay] = useState('20');
  const [dueDay, setDueDay] = useState('5');
  const [paymentWallet, setPaymentWallet] = useState<number | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cards = useQuery({ queryKey: ['credit_cards'], queryFn: async () => (await api.get<{ credit_cards: CardSummary[] }>('/credit-cards/')).data.credit_cards });

  const transferSources = wallets.filter(w => w.wallet_type !== 'CREDIT');

  function open(next: typeof dialog, wallet?: Wallet) {
    setMenu(null);
    setPaymentWallet(wallet ? cards.data?.find(card => card.wallet_id === wallet.id)?.payment_wallet_id ?? '' : '');
    setTarget(wallet ?? null);
    setName(wallet?.name ?? '');
    setKind('REGULAR');
    setAmount('');
    setStatementDay('20');
    setDueDay('5');
    setError('');
    setDialog(next);
  }

  function close() {
    if (!busy) setDialog(null);
  }

  const amountValue = parseCurrencyInput(amount);
  const moneyValid = /^\d{1,13}(?:\.\d{1,2})?$/.test(amountValue);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (dialog === 'create') {
        if (kind === 'CREDIT') await api.post('/credit-cards/', { name, credit_limit: amountValue, statement_day: Number(statementDay), payment_due_day: Number(dueDay), payment_wallet_id: paymentWallet || null });
        else await api.post('/wallets/', { name, wallet_type: kind, current_amount: amountValue || '0' });
      } else if (dialog === 'funding' && target) {
        await api.patch('/credit-cards/', { wallet_id: target.id, payment_wallet_id: paymentWallet || null });
      } else if (dialog === 'rename' && target) await api.patch(`/wallets/${target.id}/`, { name });
      else if (dialog === 'delete' && target) await api.delete(`/wallets/${target.id}/`);
      await client.invalidateQueries({ predicate: query => query.queryKey[0] !== 'account_profile' });
      setDialog(null);
      enqueueSnackbar(t('wallet_saved'), { variant: 'success' });
    } catch (error) {
      const data = isAxiosError(error) ? error.response?.data : null;
      const message = data?.message || data?.detail || Object.values(data || {}).flat()[0];
      setError(typeof message === 'string' ? message : t('operation_failed'));
    } finally {
      setBusy(false);
    }
  }
  const typeLabel = (type: Wallet['wallet_type']) => t(type === 'CREDIT' ? 'wallet_credit' : type === 'SAVINGS' ? 'wallet_savings' : 'wallet_regular');

  return <>
    <Stack direction="row" flexWrap="wrap" alignItems="center" justifyContent="space-between" gap={2} mb={2}>
      <Typography component="h2" variant="h6" fontWeight={600}>{t('wallet_settings')}</Typography>
      <Button variant="contained" startIcon={<AddIcon />} onClick={() => open('create')}>{t('add_wallet')}</Button>
    </Stack>
    {cards.isError && <Alert severity="error" sx={{ mb: 2 }} action={
      <Button color="inherit" onClick={() => void cards.refetch()}>{t('retry_load')}</Button>
    }>{t('unable_to_load_data')}</Alert>}
    <Stack spacing={1.5}>
      {wallets.map(wallet => {
        const card = cards.data?.find(item => item.wallet_id === wallet.id);
        const isActive = wallet.id === walletId;
        const isCredit = wallet.wallet_type === 'CREDIT';
        return (
          <Box key={wallet.id} sx={{ p: { xs: 1.5, sm: 2 }, bgcolor: paletteTokens.bgCard, border: 1, borderColor: 'divider', borderRadius: 2 }}>
            <Stack direction="row" alignItems="flex-start" gap={1.5}>
              <Box flex={1} minWidth={0}>
                <Typography component="h3" variant="subtitle1" fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>{wallet.name}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {typeLabel(wallet.wallet_type)}{isActive && <> · {t('active_wallet')}</>}
                </Typography>
              </Box>
              <IconButton
                aria-label={t('wallet_actions', { name: wallet.name })}
                aria-haspopup="menu"
                aria-expanded={menu?.wallet.id === wallet.id ? true : undefined}
                onClick={event => setMenu({ wallet, anchor: event.currentTarget })}
              ><MoreHorizIcon /></IconButton>
            </Stack>
            <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1} mt={1.25}>
              <Typography variant="body2" color="text.secondary">{t(isCredit ? 'credit_available' : 'balance')}</Typography>
              <Typography variant="h6" fontWeight={600}>{formatValue(wallet.current_amount)}</Typography>
            </Stack>
            {card && <Stack spacing={0.25} mt={0.75}>
              <Typography variant="body2">{t('credit_debt')} · {formatValue(card.total_outstanding_debt)} · {dayjs(card.payment_due_date).format('DD/MM/YYYY')}</Typography>
              <Typography variant="body2" color="text.secondary">
                {t('credit_payment_wallet')} · {transferSources.find(item => item.id === card.payment_wallet_id)?.name ?? t('credit_payment_unassigned')}
              </Typography>
            </Stack>}
          </Box>
        );
      })}
    </Stack>
    <Menu anchorEl={menu?.anchor} open={menu !== null} onClose={() => setMenu(null)}>
      {menu && [
        ...(menu.wallet.id === walletId ? [] : [
          <MenuItem key="select" onClick={() => {
            setMenu(null);
            void selectWallet(menu.wallet.id).catch(() => enqueueSnackbar(t('operation_failed'), { variant: 'error' }));
          }}>{t('use_wallet')}</MenuItem>,
        ]),
        <MenuItem key="rename" onClick={() => open('rename', menu.wallet)}>{t('rename_wallet')}</MenuItem>,
        ...(menu.wallet.wallet_type === 'CREDIT' ? [
          <MenuItem key="funding" disabled={!cards.data?.some(card => card.wallet_id === menu.wallet.id)}
            onClick={() => open('funding', menu.wallet)}>{t('credit_choose_payment_wallet')}</MenuItem>,
        ] : [
          <MenuItem key="delete" disabled={wallets.length < 2 || Number(menu.wallet.current_amount) !== 0}
            onClick={() => open('delete', menu.wallet)} sx={{ color: 'error.main' }}>{t('delete_empty_wallet')}</MenuItem>,
        ]),
      ]}
    </Menu>
    <Dialog open={dialog !== null} onClose={close} fullWidth maxWidth="sm">
      <DialogTitle>{t(dialog === 'rename' ? 'rename_wallet' : dialog === 'delete' ? 'delete_empty_wallet' : dialog === 'funding' ? 'credit_choose_payment_wallet' : 'add_wallet')}</DialogTitle>
      <DialogContent><Stack spacing={2} pt={1}>
        {dialog === 'delete' ? <Alert severity="warning">{t('wallet_delete_confirm')} {target?.name}</Alert>
          : dialog !== 'funding' && <>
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
          || (dialog === 'create' && ((!moneyValid && amount !== '') || (kind === 'CREDIT' && Number(amountValue) <= 0)))} onClick={() => void submit()}>
          {t(dialog === 'delete' ? 'delete_empty_wallet' : 'save_changes')}
        </Button>
      </DialogActions>
    </Dialog>
  </>;
}
