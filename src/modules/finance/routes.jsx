/**
 * Routes du module Finance / Dépenses. Une entrée par zone protégée par PIN ;
 * les sous-routes sont déclarées dans FinanceModule / ExpensesModule pour que
 * le cadre PIN reste monté pendant la navigation interne.
 *
 * Chemins servis :
 *   /finance                 → FinanceScreen
 *   /expenses                → ExpensesScreen
 *   /expenses/nouvelle       → NouvelleDepenseScreen
 *   /expenses/categories     → ExpenseCategoriesScreen
 *   /expenses/:expenseId     → PartnerExpenseDetailScreen
 */
import { FinanceModule } from './FinanceModule';
import { ExpensesModule } from './ExpensesModule';

export const routes = [
  { path: '/finance/*', element: <FinanceModule /> },
  { path: '/expenses/*', element: <ExpensesModule /> },
];

// Entrées de menu proposées (le coordinateur décide) — déjà présentes dans AppShell.
export const menu = [
  { label: 'Finance', icon: '📈', to: '/finance' },
  { label: 'Dépenses', icon: '💸', to: '/expenses' },
];
