import { BeneficiariesPage } from './BeneficiariesPage';
import { BeneficiaryCategoriesPage } from './BeneficiaryCategoriesPage';
import { BeneficiaryCreatePage } from './BeneficiaryCreatePage';
import { BeneficiaryDetailPage } from './BeneficiaryDetailPage';
import { CustomerCreatePage } from './CustomerCreatePage';
import { CustomerDetailPage } from './CustomerDetailPage';
import { CustomerImportPage } from './CustomerImportPage';
import { CustomersPage } from './CustomersPage';
import { SmsHistoryPage } from './SmsHistoryPage';
import { SmsRechargePage } from './SmsRechargePage';

export const routes = [
  { path: '/customers', element: <CustomersPage /> },
  { path: '/customers/nouveau', element: <CustomerCreatePage /> },
  { path: '/customers/import', element: <CustomerImportPage /> },
  { path: '/customers/:customerId', element: <CustomerDetailPage /> },
  { path: '/beneficiaries', element: <BeneficiariesPage /> },
  { path: '/beneficiaries/nouveau', element: <BeneficiaryCreatePage /> },
  { path: '/beneficiaries/categories', element: <BeneficiaryCategoriesPage /> },
  { path: '/beneficiaries/:beneficiaryId', element: <BeneficiaryDetailPage /> },
  { path: '/sms/recharge', element: <SmsRechargePage /> },
  { path: '/sms/historique', element: <SmsHistoryPage /> },
];

// Entrées de menu proposées (le coordinateur décide) :
export const menu = [
  { label: 'Clients', icon: '👥', to: '/customers' },
  { label: 'Bénéficiaires', icon: '💰', to: '/beneficiaries' },
];

// Modale « Nouveau client » réutilisable (vente rapide, facture).
export { CustomerCreateModal } from './CustomerForm';
