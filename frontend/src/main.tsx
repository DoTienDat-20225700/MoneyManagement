import ReactDOM from "react-dom/client";
import { createBrowserRouter, Navigate } from "react-router-dom";
import Root from "./routes/Root";
import Error from "./routes/Error";
import SignUp from "./routes/SignUp";
import SignIn from "./routes/SignIn";
import ForgotPassword from "./routes/ForgotPassword";
import ResetPassword from "./routes/ResetPassword";
import Home from "./routes/Home";
import Transactions from "./routes/Transactions";
import Budgets from "./routes/Budgets";
import SavingPlans from "./routes/SavingPlans";
import Reports from "./routes/Reports";
import App from "./App";
import PersistLogin from "./components/auth/PersistLogin";
import "./main.css";
import AuthRoot from "./routes/AuthRoot";
import Settings from "./routes/Settings";
import Debts from "./routes/Debts";
import { FinanceProvider } from './context/FinanceContext';
export const router = createBrowserRouter([

  {
    path: "/",
    element: <PersistLogin />,
    errorElement: <Error />,
    children: [
      {
        element: <FinanceProvider><Root /></FinanceProvider>,
        children: [
          {
            index: true,
            element: <Home />,
          },
          {
            path: "transactions",
            element: <Transactions />,
          },
          { path: 'wallets', element: <Navigate to='/settings?tab=wallets' replace /> },
          {
            path: "budgets",
            element: <Budgets />,
          },
          {
            path: "reports",
            element: <Reports />,
          },
          {
            path: "saving-plans",
            element: <SavingPlans />,
          },
          {
            path: "debts",
            element: <Debts />,
          },
          {
            path: "settings",
            element: <Settings />,
          },
        ],

      },
    ],
  },
  {
    path: "/auth/",
    element: <AuthRoot />,
    errorElement: <Error />,
    children: [
      {
        path: "sign-up",
        element: <SignUp />,
      },
      {
        path: "sign-in",
        element: <SignIn />,
      },
      { path: "forgot-password", element: <ForgotPassword /> },
      { path: "reset-password", element: <ResetPassword /> },
    ],
  },
]);

const root = ReactDOM.createRoot(
  document.getElementById("root") as HTMLElement
);

root.render(<App />);
