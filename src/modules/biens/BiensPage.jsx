/**
 * Cadre des écrans Biens / Hôtel : ModulePage + contrôle du secteur de
 * l'entreprise active. Une entreprise immobilier ouvre `/biens`, une entreprise
 * hôtel `/hotel` (koumi-pay : onglet Biens ↔ onglet Hôtel, même workflow).
 */
import { Link } from 'react-router-dom';
import { ModulePage, CenterMessage } from '../../components/layout/ModulePage';
import { normalizeSector, shopTabLabel } from '../../utils/sector';

const EXPECTED_SECTOR = { biens: 'immobilier', hotel: 'hotel' };

function WrongSector({ shop, variant }) {
  const sector = normalizeSector(shop.sector);
  const other = sector === 'hotel' ? '/hotel' : sector === 'immobilier' ? '/biens' : null;
  const wanted = variant === 'hotel' ? 'Hôtel' : 'Biens';
  return (
    <CenterMessage
      title={`Module ${wanted} indisponible`}
      message={
        variant === 'hotel'
          ? `« ${shop.name} » n'est pas une entreprise du secteur Hôtel / Résidence : l'onglet Hôtel lui est fermé.`
          : `« ${shop.name} » n'est pas une entreprise du secteur Biens et immobilier : l'onglet Biens lui est fermé.`
      }
      action={
        other ? (
          <Link to={other} className="px-4 py-2.5 rounded-xl bg-emerald text-white text-sm font-medium">
            Ouvrir l'onglet {shopTabLabel(shop.sector)}
          </Link>
        ) : (
          <Link to="/" className="px-4 py-2.5 rounded-xl border border-border text-navy text-sm font-medium">
            Retour à l'accueil
          </Link>
        )
      }
    />
  );
}

/**
 * @param {{ variant: 'biens'|'hotel', children: (shop) => any, strict?: boolean }} props
 * `strict` (défaut vrai) : refuse l'écran si le secteur ne correspond pas.
 */
export function BiensPage({ variant = 'biens', children, strict = true }) {
  return (
    <ModulePage wide>
      {(shop) =>
        strict && normalizeSector(shop.sector) !== EXPECTED_SECTOR[variant] ? (
          <WrongSector shop={shop} variant={variant} />
        ) : (
          children(shop)
        )
      }
    </ModulePage>
  );
}
