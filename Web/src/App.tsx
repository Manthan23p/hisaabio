import { lazy, Suspense } from 'react';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { Layout } from './components/Layout';
import { PageSkeleton } from './components/ui';
import DashboardPage from './pages/Dashboard';
import ExpensesPage from './pages/Expenses';
import ExpenseFormPage from './pages/ExpenseForm';
import ExpenseDetailPage from './pages/ExpenseDetail';
import SettlementsPage from './pages/Settlements';
import UsersPage from './pages/Users';
import UserDetailPage from './pages/UserDetail';
import { useData } from './hooks/useData';
import { EmptyState } from './components/ui';
import { CircleAlert, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';

const SettingsPage = lazy(() => import('./pages/Settings'));

function NotFound() {
  return (
    <div className="page">
      <div className="card">
        <EmptyState icon={<Compass size={30} />} title="Page not found" actions={<Link className="btn btn-primary" to="/">Go to Home</Link>}>
          This page does not exist.
        </EmptyState>
      </div>
    </div>
  );
}

function DbGate({ children }: { children: React.ReactNode }) {
  const { error } = useData();
  if (error) {
    return (
      <div className="page" style={{ maxWidth: 520, margin: '15vh auto', padding: 16 }}>
        <div className="card">
          <EmptyState icon={<CircleAlert size={30} />} title="Cannot open your data">
            {error}
          </EmptyState>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

// Hash routing keeps deep links working on any static host and offline, with no server rewrites.
const router = createHashRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'expenses', element: <ExpensesPage /> },
      { path: 'expenses/:id', element: <ExpenseDetailPage /> },
      { path: 'expenses/:id/edit', element: <ExpenseFormPage /> },
      { path: 'add', element: <ExpenseFormPage /> },
      { path: 'settlements', element: <SettlementsPage /> },
      { path: 'users', element: <UsersPage /> },
      { path: 'users/:id', element: <UserDetailPage /> },
      {
        path: 'settings',
        element: (
          <Suspense fallback={<PageSkeleton variant="list" />}>
            <SettingsPage />
          </Suspense>
        ),
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export default function App() {
  return (
    <DbGate>
      <RouterProvider router={router} />
    </DbGate>
  );
}
