import { useRef, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import { useSnackbar } from 'notistack';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { useFinance } from '../context/FinanceContext';
import { useAuth } from '../hooks/useAuth';
import useAxiosPrivate from '../hooks/useAxiosPrivate';
import { paletteTokens } from '../theme';

export default function AccountDataSettings() {
  const { t } = useLanguage();
  const { profile, reloadWallets } = useFinance();
  const { clearSession } = useAuth();
  const api = useAxiosPrivate();
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const [dialog, setDialog] = useState<'restore' | 'delete' | null>(null);
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [backup, setBackup] = useState<Record<string, any> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const backupInput = useRef<HTMLInputElement>(null);
  const close = () => { if (!busy) { setDialog(null); setPassword(''); setEmail(''); setBackup(null); setError(''); } };

  async function downloadBackup() {
    setBusy(true);
    try {
      const response = await api.get('/account/backup/', { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `moneymanager-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    } catch { enqueueSnackbar(t('operation_failed'), { variant: 'error' }); }
    finally { setBusy(false); }
  }

  async function readBackup(file?: File) {
    setError(''); setBackup(null);
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error();
      const data = JSON.parse(await file.text());
      if (data?.format !== 'moneymanagement-account' || data.version !== 1 || !Array.isArray(data.records)) throw new Error();
      setBackup(data);
    } catch { setError(t('operation_failed')); }
  }

  async function confirm() {
    setBusy(true); setError('');
    try {
      if (dialog === 'delete') {
        await api.post('/account/delete/', { password, confirm_email: email });
        localStorage.removeItem(`mm_wallet:${profile.email}`);
        clearSession(); navigate('/auth/sign-in', { replace: true });
      } else {
        const response = await api.post('/account/backup/', { password, backup });
        await reloadWallets();
        enqueueSnackbar(t('restore_success', { count: response.data.wallets_restored }), { variant: 'success' });
        setDialog(null); setPassword(''); setBackup(null);
      }
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.response?.data?.password?.[0];
      setError(typeof message === 'string' ? message : t('operation_failed'));
    } finally { setBusy(false); }
  }

  return <Box
    sx={{
      p: { xs: 2, sm: 3 },
      bgcolor: paletteTokens.bgCard,
      border: `1px solid ${paletteTokens.divider}`,
      borderRadius: 2,
    }}
  >
    <Typography component="h2" variant="h6" mb={2}>{t('data_and_privacy')}</Typography>
    <Typography variant="body2" color="text.secondary" mb={2}>{t('backup_hint')}</Typography>
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems="flex-start">
      <Button variant="outlined" disabled={busy} onClick={() => void downloadBackup()}>{t('backup_account')}</Button>
      <Button variant="outlined" disabled={busy} onClick={() => setDialog('restore')}>{t('restore_backup')}</Button>
      <Button color="error" disabled={busy} onClick={() => setDialog('delete')}>{t('delete_account')}</Button>
    </Stack>
    <Dialog open={dialog !== null} onClose={close} fullWidth maxWidth="sm">
      <DialogTitle>{t(dialog === 'delete' ? 'delete_account' : 'restore_backup')}</DialogTitle>
      <DialogContent><Stack spacing={2} pt={1}>
        <Alert severity={dialog === 'delete' ? 'warning' : 'info'}>{t(dialog === 'delete' ? 'delete_account_hint' : 'restore_hint')}</Alert>
        {dialog === 'restore' && <>
          <Button variant="outlined" disabled={busy} onClick={() => backupInput.current?.click()}>{t('backup_file')}</Button>
          <input ref={backupInput} aria-label={t('backup_file')} type="file" accept=".json,application/json" hidden disabled={busy}
            onChange={event => void readBackup(event.target.files?.[0])} />
          {backup && <Typography variant="body2">{backup.records.filter((row: any) => row.model?.toLowerCase() === 'hubmodels.wallet').length} {t('wallets')}</Typography>}
          {backup?.preferences?.monthly_cycle_start_day !== undefined && backup.preferences.monthly_cycle_start_day !== profile.monthly_cycle_start_day &&
            <Alert severity="warning">{t('backup_cycle_notice', { day: backup.preferences.monthly_cycle_start_day })}</Alert>}
        </>}
        {dialog === 'delete' && <TextField label={t('confirm_email')} value={email} onChange={event => setEmail(event.target.value)} disabled={busy} autoComplete="off" />}
        <TextField label={t('current_password')} type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} disabled={busy} />
        {error && <Alert severity="error">{error}</Alert>}
      </Stack></DialogContent>
      <DialogActions><Button onClick={close} disabled={busy}>{t('cancel')}</Button>
        <Button variant="contained" color={dialog === 'delete' ? 'error' : 'primary'} onClick={() => void confirm()}
          disabled={busy || !password || (dialog === 'delete' ? email !== profile.email : !backup)}>
          {t(dialog === 'delete' ? 'delete_account' : 'restore_backup')}
        </Button>
      </DialogActions>
    </Dialog>
  </Box>;
}
