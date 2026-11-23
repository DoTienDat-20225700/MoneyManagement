import { CustomLabel } from "./CustomLabel";

export interface Wallet {
  id: number;
  name: string;
  wallet_type: 'REGULAR' | 'SAVINGS' | 'CREDIT';
  current_amount: number;
  monthly_earnings: number;
  monthly_expenses: number;
  labels?: CustomLabel[];
}
