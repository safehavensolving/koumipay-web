/**
 * Module Dépenses — un seul point d'entrée `/expenses/*` avec ses sous-routes.
 *
 * `PinProtectedScreen` reverrouille le module au démontage : un cadre unique
 * (AppShell + PIN « expenses ») reste monté pendant la navigation interne
 * (liste → nouvelle dépense → détail → catégories), comme ProtectedExpensesScreen
 * sur le mobile. Il se reverrouille dès qu'on quitte le module.
 */
import { Navigate, Route, Routes } from 'react-router-dom';
import { ModulePage } from '../../components/layout/ModulePage';
import { ExpensesScreen } from './ExpensesPage';
import { NewExpenseScreen } from './NewExpensePage';
import { ExpenseDetailScreen } from './ExpenseDetailPage';
import { ExpenseCategoriesScreen } from './ExpenseCategoriesPage';

function ExpensesRoutes({ shop }) {
  return (
    <Routes>
      <Route index element={<ExpensesScreen shop={shop} />} />
      <Route path="nouvelle" element={<NewExpenseScreen shop={shop} />} />
      <Route path="categories" element={<ExpenseCategoriesScreen />} />
      <Route path=":expenseId" element={<ExpenseDetailScreen />} />
      <Route path="*" element={<Navigate to="/expenses" replace />} />
    </Routes>
  );
}

export function ExpensesModule() {
  return (
    <ModulePage pinModuleKey="expenses" title="Dépenses" wide>
      {(shop) => <ExpensesRoutes key={shop.id} shop={shop} />}
    </ModulePage>
  );
}
