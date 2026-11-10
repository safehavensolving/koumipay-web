/**
 * Module Finance — point d'entrée `/finance/*` (même cadre PIN « finance »
 * que le module Stock / Dépenses). Un seul écran aujourd'hui ; les liens
 * inconnus retombent sur /finance.
 */
import { Navigate, Route, Routes } from 'react-router-dom';
import { ModulePage } from '../../components/layout/ModulePage';
import { FinanceScreen } from './FinancePage';

export function FinanceModule() {
  return (
    <ModulePage pinModuleKey="finance" title="Finance" wide>
      {(shop) => (
        <Routes key={shop.id}>
          <Route index element={<FinanceScreen shop={shop} />} />
          <Route path="*" element={<Navigate to="/finance" replace />} />
        </Routes>
      )}
    </ModulePage>
  );
}
