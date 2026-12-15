import { useState } from 'react';
import { Alert, Box, Button, Checkbox, FormControlLabel, Skeleton, Stack, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useFinance } from '../../context/FinanceContext';
import { useLanguage } from '../../context/LanguageContext';
import useAxiosPrivate from '../../hooks/useAxiosPrivate';

interface Transfer {
  id: number;
  from_wallet_id: number;
  from_wallet_name: string;
  to_wallet_id: number;
  to_wallet_name: string;
  amount: string;
  fee: string;
  date: string;
}

export default function TransferHistory() {
  const { walletId } = useFinance();
  const { language, t } = useLanguage();
  const api = useAxiosPrivate();
  const [allWallets, setAllWallets] = useState(false);
  const query = useQuery({
    queryKey: ['transfers'],
    queryFn: async () => (await api.get<{ transfers: Transfer[] }>('/transfers/')).data.transfers,
  });
  const transfers = query.data?.filter(transfer => allWallets || transfer.from_wallet_id === walletId || transfer.to_wallet_id === walletId) ?? [];
  const formatAmount = new Intl.NumberFormat(language === 'vi' ? 'vi-VN' : 'en-US', { maximumFractionDigits: 2 });

  return <Stack spacing={1.5}>
    <FormControlLabel
      control={<Checkbox checked={allWallets} onChange={event => setAllWallets(event.target.checked)} />}
      label={t('transfer_all_wallets')}
    />
    {query.isPending ? <Skeleton variant="rounded" height={76} /> : query.isError ? (
      <Alert severity="error" action={<Button color="inherit" onClick={() => void query.refetch()}>{t('retry_load')}</Button>}>
        {t('unable_to_load_data')}
      </Alert>
    ) : transfers.length === 0 ? (
      <Typography color="text.secondary">{t('no_transfers')}</Typography>
    ) : transfers.map(transfer => (
      <Box key={transfer.id} sx={{ p: 2, bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2 }}>
        <Stack direction="row" justifyContent="space-between" flexWrap="wrap" gap={1}>
          <Typography fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>{transfer.from_wallet_name} → {transfer.to_wallet_name}</Typography>
          <Typography fontWeight={600}>{formatAmount.format(Number(transfer.amount))} đ</Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary">
          {dayjs(transfer.date).format('DD/MM/YYYY')} · {t('transfer_fee')} {formatAmount.format(Number(transfer.fee))} đ
        </Typography>
      </Box>
    ))}
  </Stack>;
}
