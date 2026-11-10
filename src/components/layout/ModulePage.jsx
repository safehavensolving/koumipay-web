/**
 * Cadre commun des modules portés depuis KOUMI PAI mobile : AppShell +
 * entreprise active obligatoire (pas de filtre par secteur — le tronc commun
 * est identique pour tous les comptes). `children(shop)` reçoit l'entreprise.
 * Option `pinModuleKey` : écran protégé par le code PIN (Finance, Dépenses, Stock…).
 */
import { AppShell } from './AppShell';
import { PinProtectedScreen } from '../security/PinProtectedScreen';
import { useShop } from '../../contexts/ShopContext';
import { CenterMessage, Spinner } from '../boutique/BoutiqueLayout';

export { PageHeader, CenterMessage, Spinner, Chip, PeriodChips, PERIODS } from '../boutique/BoutiqueLayout';

export function ModulePage({ children, title, pinModuleKey, wide = false }) {
  const { activeShop, shopsLoaded, shopsLoading, shopsError } = useShop();
  let body;
  if (!shopsLoaded || shopsLoading) body = <Spinner />;
  else if (shopsError) body = <CenterMessage title="Entreprises indisponibles" message={shopsError} />;
  else if (!activeShop) body = <CenterMessage title="Aucune entreprise active" message="Créez ou sélectionnez votre entreprise." />;
  else body = children(activeShop);

  if (pinModuleKey && activeShop) {
    body = (
      <PinProtectedScreen title={title} subtitle="Saisissez votre code PIN pour ouvrir cet écran sensible." moduleKey={pinModuleKey}>
        {body}
      </PinProtectedScreen>
    );
  }
  return (
    <AppShell>
      <div className={wide ? 'max-w-6xl mx-auto' : 'max-w-5xl mx-auto'}>{body}</div>
    </AppShell>
  );
}
