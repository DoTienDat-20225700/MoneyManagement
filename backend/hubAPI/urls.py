from django.urls import path
from rest_framework_simplejwt.views import (
    TokenRefreshView,
)

from .reports_views import (
    ReportSummaryAPIView,
    ReportTransactionsAPIView,
    ReportExportCSVAPIView,
    ReportExportExcelAPIView,
    ReportExportPDFAPIView,
)
from .transfer_views import TransferAPIView
from .credit_card_views import CreditCardAPIView, CreditCardPayAPIView
from .job_views import ScheduledJobsLogAPIView
from .password_reset import PasswordResetRequestView, PasswordResetValidateView, PasswordResetConfirmView
from .wallet_views import WalletListAPIView
from .account_views import AccountBackupAPIView, AccountDeleteAPIView
from .forecast_views import ForecastHistoryExportAPIView
from .views import (MyTokenObtainPairView, MyTokenRefreshView, LogoutAPIView, TransactionAPIView, get_saving_plans, get_transactions,
                    get_routes, create_user, WalletAPIView, ProfileAPIView, LabelAPIView, ImportInvoicesAPIView, ImportPreviewAPIView, SavingPlanAPIView,
                    SavingPlanContributionAPIView, BudgetAPIView, BudgetSummaryAPIView,
                    BudgetCheckImpactAPIView, BudgetRebalanceAPIView, BudgetRebalanceSuggestionsAPIView,
                    DebtAPIView, DebtPaymentAPIView, DebtSummaryAPIView, CashFlowForecastAPIView)

urlpatterns = [
    path('', get_routes),
    path('token/', MyTokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('token/refresh/', MyTokenRefreshView.as_view(), name='token_refresh'),
    path('register/', create_user, name='create_user'),
    path('password-reset/', PasswordResetRequestView.as_view(), name='password_reset'),
    path('password-reset/validate/', PasswordResetValidateView.as_view(), name='password_reset_validate'),
    path('password-reset/confirm/', PasswordResetConfirmView.as_view(), name='password_reset_confirm'),
    path('logout/', LogoutAPIView.as_view(), name='logout'),
    path('profile/', ProfileAPIView.as_view(), name='profile'),
    path('profile', ProfileAPIView.as_view(), name='profile_no_slash'),
    path('wallet/', WalletAPIView.as_view(), name='wallet'),
    path('wallets/', WalletListAPIView.as_view(), name='wallets'),
    path('wallets/<int:wallet_pk>/', WalletListAPIView.as_view(), name='wallet_detail'),
    path('account/backup/', AccountBackupAPIView.as_view(), name='account_backup'),
    path('account/delete/', AccountDeleteAPIView.as_view(), name='account_delete'),
    path('labels/', LabelAPIView.as_view(), name='labels'),
    path('label/', LabelAPIView.as_view(), name='label'),
    path('labels/<int:label_pk>', LabelAPIView.as_view(), name='label'),
    path('label/<int:label_pk>', LabelAPIView.as_view(), name='label_singular'),
    path('savingplans/', SavingPlanAPIView.as_view(), name='saving_plans'),
    path('savingplan/', SavingPlanAPIView.as_view(), name='saving_plan'),
    path('savingplans/<int:saving_plan_pk>', SavingPlanAPIView.as_view(), name='saving_plan_detail'),
    path('savingplan/<int:saving_plan_pk>', SavingPlanAPIView.as_view(), name='saving_plan_detail_singular'),
    path('savingplans/<int:saving_plan_pk>/contributions/', SavingPlanContributionAPIView.as_view(), name='saving_plan_contributions'),
    path('savingplan/<int:saving_plan_pk>/contributions/', SavingPlanContributionAPIView.as_view(), name='saving_plan_contributions_singular'),
    path('savingplans/<int:saving_plan_pk>/contributions/<int:contribution_pk>', SavingPlanContributionAPIView.as_view(), name='saving_plan_contribution_detail'),
    path('savingplans/<int:saving_plan_pk>/contributions/<int:contribution_pk>/', SavingPlanContributionAPIView.as_view(), name='saving_plan_contribution_detail_slash'),
    path('savingplan/<int:saving_plan_pk>/contributions/<int:contribution_pk>', SavingPlanContributionAPIView.as_view(), name='saving_plan_contribution_detail_singular'),
    path('savingplan/<int:saving_plan_pk>/contributions/<int:contribution_pk>/', SavingPlanContributionAPIView.as_view(), name='saving_plan_contribution_detail_singular_slash'),
    path('budgets/', BudgetAPIView.as_view(), name='budgets'),
    path('budget/', BudgetAPIView.as_view(), name='budget'),
    path('budgets/summary/', BudgetSummaryAPIView.as_view(), name='budgets_summary'),
    path('budget/summary/', BudgetSummaryAPIView.as_view(), name='budget_summary_singular'),
    path('budgets/check-impact/', BudgetCheckImpactAPIView.as_view(), name='budget_check_impact'),
    path('budgets/rebalance/', BudgetRebalanceAPIView.as_view(), name='budget_rebalance'),
    path('budgets/rebalance-suggestions/', BudgetRebalanceSuggestionsAPIView.as_view(), name='budget_rebalance_suggestions'),
    path('budgets/<int:budget_pk>', BudgetAPIView.as_view(), name='budget_detail'),
    path('budget/<int:budget_pk>', BudgetAPIView.as_view(), name='budget_detail_singular'),
    path('debts/', DebtAPIView.as_view(), name='debts'),
    path('debt/', DebtAPIView.as_view(), name='debt'),
    path('debts/summary/', DebtSummaryAPIView.as_view(), name='debts_summary'),
    path('debt/summary/', DebtSummaryAPIView.as_view(), name='debt_summary_singular'),
    path('debts/<int:debt_pk>', DebtAPIView.as_view(), name='debt_detail'),
    path('debts/<int:debt_pk>/', DebtAPIView.as_view(), name='debt_detail_slash'),
    path('debt/<int:debt_pk>', DebtAPIView.as_view(), name='debt_detail_singular'),
    path('debt/<int:debt_pk>/', DebtAPIView.as_view(), name='debt_detail_singular_slash'),
    path('debts/<int:debt_pk>/payments/', DebtPaymentAPIView.as_view(), name='debt_payments'),
    path('debts/<int:debt_pk>/payments', DebtPaymentAPIView.as_view(), name='debt_payments_no_slash'),
    path('debts/<int:debt_pk>/payments/<int:payment_pk>', DebtPaymentAPIView.as_view(), name='debt_payment_detail'),
    path('debts/<int:debt_pk>/payments/<int:payment_pk>/', DebtPaymentAPIView.as_view(), name='debt_payment_detail_slash'),
    path('reports/summary/', ReportSummaryAPIView.as_view(), name='reports_summary'),
    path('reports/transactions/', ReportTransactionsAPIView.as_view(), name='reports_transactions'),
    path('reports/export/csv/', ReportExportCSVAPIView.as_view(), name='reports_export_csv'),
    path('reports/export/excel/', ReportExportExcelAPIView.as_view(), name='reports_export_excel'),
    path('reports/export/pdf/', ReportExportPDFAPIView.as_view(), name='reports_export_pdf'),
    path('transactions/', get_transactions, name='transactions'),
    path('transaction/', TransactionAPIView.as_view(), name='transaction'),
    path('transaction/<int:transaction_pk>', TransactionAPIView.as_view(), name='transaction'),
    path('import/', ImportInvoicesAPIView.as_view(), name='import'),
    path('import/preview/', ImportPreviewAPIView.as_view(), name='import_preview'),
    path('forecast/cashflow/', CashFlowForecastAPIView.as_view(), name='forecast_cashflow'),
    path('forecast/history.csv', ForecastHistoryExportAPIView.as_view(), name='forecast_history'),
    path('forecast/cashflow', CashFlowForecastAPIView.as_view(), name='forecast_cashflow_no_slash'),
    path('transfers/', TransferAPIView.as_view(), name='transfers'),
    path('credit-cards/', CreditCardAPIView.as_view(), name='credit_cards'),
    path('credit-cards/pay/', CreditCardPayAPIView.as_view(), name='credit_cards_pay'),
    path('scheduled-jobs/', ScheduledJobsLogAPIView.as_view(), name='scheduled_jobs_log'),
]



