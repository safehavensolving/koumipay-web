import { FacturationPage } from './pages/FacturationPage';
import { QuickInvoicePage } from './pages/QuickInvoicePage';
import { InvoiceDetailPage } from './pages/InvoiceDetailPage';
import { InvoicePreviewPage } from './pages/InvoicePreviewPage';
import { HistoriquePage } from './pages/HistoriquePage';
import { DocumentSettingsPage } from './pages/DocumentSettingsPage';
import { DocumentTemplatesPage } from './pages/DocumentTemplatesPage';

export const routes = [
  { path: '/historique', element: <HistoriquePage /> },
  { path: '/facturation', element: <FacturationPage /> },
  { path: '/facturation/nouvelle', element: <QuickInvoicePage /> },
  { path: '/facturation/:invoiceId', element: <InvoiceDetailPage /> },
  { path: '/facturation/:invoiceId/apercu', element: <InvoicePreviewPage /> },
  { path: '/account/documents', element: <DocumentSettingsPage /> },
  { path: '/account/documents/modeles', element: <DocumentTemplatesPage /> },
];

// Entrées de menu proposées (le coordinateur décide) :
export const menu = [
  { label: 'Ventes', icon: '🧾', to: '/historique' },
  { label: 'Facturation', icon: '📄', to: '/facturation' },
];
