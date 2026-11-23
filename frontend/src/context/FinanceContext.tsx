import { createContext, Fragment, ReactNode, useContext, useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress } from '@mui/material';
import { Navigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiPrivate } from '../api/services/Api';
import useAxiosPrivate from '../hooks/useAxiosPrivate';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from './LanguageContext';
import { Wallet } from '../models/Wallet';

interface Profile {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  monthly_cycle_start_day: number;
}
interface FinanceState {
  wallets: Wallet[];
  walletId: number;
  profile: Profile;
  selectWallet: (id: number) => Promise<void>;
  reloadWallets: () => Promise<void>;
  saveCycleDay: (day: number) => Promise<void>;
}
const FinanceContext = createContext<FinanceState | undefined>(undefined);

export function FinanceProvider({ children }: { children: ReactNode }) {
  const { authTokens, user } = useAuth();
  const { t } = useLanguage();
  const api = useAxiosPrivate();
  const client = useQueryClient();
  const [walletId, setWalletId] = useState<number | null>(null);
  const owner = user?.email;
  const profileQuery = useQuery({
    queryKey: ['account_profile', owner], enabled: !!authTokens,
    queryFn: async () => (await api.get<Profile>('/profile/')).data,
  });
  const walletsQuery = useQuery({
    queryKey: ['wallets', owner], enabled: !!authTokens,
    queryFn: async () => (await api.get<Wallet[]>('/wallets/')).data,
  });
  const wallets = walletsQuery.data;

  useEffect(() => {
    if (!wallets?.length || !owner) return;
    const saved = Number(localStorage.getItem(`mm_wallet:${owner}`));
    const id = wallets.some(w => w.id === walletId) ? walletId!
      : wallets.some(w => w.id === saved) ? saved : wallets[0].id;
    apiPrivate.defaults.headers.common['X-Wallet-Id'] = String(id);
    setWalletId(id);
  }, [wallets, owner, walletId]);

  if (!authTokens) return <Navigate to="/auth/sign-in" replace />;
  if (profileQuery.isError || walletsQuery.isError) return (
    <Box p={3}><Alert severity="error">{t('unable_to_load_data')}</Alert>
      <Button onClick={() => { void profileQuery.refetch(); void walletsQuery.refetch(); }}>{t('retry_load')}</Button>
    </Box>
  );
  if (!profileQuery.data || !wallets?.length || walletId === null) return <Box p={3}><CircularProgress /></Box>;

  async function selectWallet(id: number) {
    if (!wallets?.some(w => w.id === id) || id === walletId) return;
    await client.cancelQueries();
    client.removeQueries({ predicate: query => !['account_profile', 'wallets'].includes(String(query.queryKey[0])) });
    apiPrivate.defaults.headers.common['X-Wallet-Id'] = String(id);
    localStorage.setItem(`mm_wallet:${owner}`, String(id));
    setWalletId(id);
  }
  async function reloadWallets() {
    await client.invalidateQueries({ queryKey: ['wallets'] });
    await client.invalidateQueries({ queryKey: ['wallet'] });
  }
  async function saveCycleDay(day: number) {
    const response = await api.patch<Profile>('/profile/', { monthly_cycle_start_day: day });
    await client.cancelQueries();
    client.removeQueries({ predicate: query => !['account_profile', 'wallets'].includes(String(query.queryKey[0])) });
    client.setQueryData(['account_profile', owner], response.data);
    await client.invalidateQueries({ queryKey: ['wallets'] });
  }
  return <FinanceContext.Provider value={{ wallets, walletId, profile: profileQuery.data, selectWallet, reloadWallets, saveCycleDay }}>
    <Fragment key={`${walletId}:${profileQuery.data.monthly_cycle_start_day}`}>{children}</Fragment>
  </FinanceContext.Provider>;
}

export function useFinance() {
  const value = useContext(FinanceContext);
  if (!value) throw new Error('FinanceProvider is required');
  return value;
}
