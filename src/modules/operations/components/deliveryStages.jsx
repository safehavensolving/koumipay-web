/**
 * La barre d'étapes, la carte et la ligne « Livrée » du §8 de la spec
 * « Livraisons : suivi par étapes, chronos et alertes » v1.2 (19 déc. 2026),
 * portées du mobile (`koumi-pay/src/components/delivery/`).
 *
 * **Même règle des trois dépôts** que le lien de suivi du 14 déc. 2026 :
 * `koumi-pay`, `koumi-buyer` et `koumipay-web` portent le même écran de
 * demande de livraison. Les libellés, les couleurs et les phrases viennent du
 * module partagé `utils/deliveryStages.js`, recopié à l'identique dans les
 * trois — c'est ce qui empêche la barre du site de nommer une étape autrement
 * que celle du téléphone.
 *
 * **Rien n'est recalculé ici** : l'étape, son libellé et le temps écoulé
 * viennent du serveur (`stage`, `stage_label`, `chrono`), et les compteurs de
 * la barre de `meta.stages`.
 */
import {
  PROGRESS_STEPS,
  STAGE_LIVE,
  formatDistance,
  formatRequestedAt,
  progressIndex,
  stageMeta,
  stageSentence,
} from '../../../utils/deliveryStages';
import { formatGnf } from '../../../utils/money';

/**
 * Un rond par étape avec son nombre, son nom dessous, l'étape choisie
 * entourée. **Les sept sont toujours rendues, même à zéro** : une case qui
 * disparaît se lit comme une étape qui n'existe pas, un zéro se lit comme
 * « rien à faire ici ». Le rond est gris tant qu'il ne compte rien.
 *
 * Un second appui sur l'étape choisie revient aux demandes en cours.
 */
export function DeliveryStageBar({ items, selected, onSelect }) {
  return (
    <div
      className="flex items-start gap-0 overflow-x-auto bg-white border border-border rounded-2xl px-3 py-2.5 mb-3"
      role="tablist"
      aria-label="Étapes des demandes de livraison"
    >
      {items.map((item, index) => {
        const meta = stageMeta(item.stage);
        const empty = item.count === 0;
        const active = selected === item.stage;
        return (
          <div key={item.stage} className="flex items-center">
            {index > 0 ? <span className="w-3.5 h-px bg-border -mt-9 shrink-0" /> : null}
            <button
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={`${item.label} : ${item.count}`}
              onClick={() => onSelect(active ? STAGE_LIVE : item.stage)}
              className="flex w-[76px] shrink-0 cursor-pointer flex-col items-center gap-1"
            >
              <span
                className="flex size-9 items-center justify-center rounded-full text-[13px] font-bold"
                style={{
                  backgroundColor: empty ? 'var(--color-light-gray, #F2F4F7)' : meta.bg,
                  border: `${active ? 2.5 : 1.5}px solid ${empty && !active ? '#E2E8F0' : meta.color}`,
                  color: empty ? '#64748B' : meta.color,
                }}
              >
                {item.count}
              </span>
              <span
                className={`text-center text-[10px] leading-[13px] ${
                  active ? 'font-semibold text-navy' : 'text-muted'
                }`}
              >
                {item.label}
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Les cinq segments du §8.2 : Attente, Assignée, Récupéré, En cours, Livrée.
 *
 * Un brouillon et une course annulée n'ont **aucun** segment coloré : l'un
 * n'est jamais parti, l'autre s'est arrêté.
 */
export function DeliveryProgressBar({ stage }) {
  const reached = progressIndex(stage);
  const color = stageMeta(stage).color;
  return (
    <div>
      <div className="flex gap-1">
        {PROGRESS_STEPS.map((step, index) => (
          <span
            key={step.key}
            className="h-1 flex-1 rounded-full"
            style={{ backgroundColor: index <= reached ? color : '#E2E8F0' }}
          />
        ))}
      </div>
      <div className="mt-1 flex gap-1">
        {PROGRESS_STEPS.map((step, index) => (
          <span
            key={step.key}
            className="flex-1 text-center text-[9.5px] text-muted"
            style={index <= reached ? { color } : undefined}
          >
            {step.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * La carte d'une demande, du brouillon à « En cours » (§8.2).
 *
 * **Une seule colonne, toute la largeur.** La grille de trois cartes coupait
 * les adresses à mi-mot (`truncate`) : « Police urbaine Lamb… » ne dit pas où
 * va le colis, et c'est la première chose qu'on vérifie en relisant une
 * demande. La date et l'heure sont en haut — c'est l'écart du 19 décembre,
 * onze livraisons comptées contre quinze facturées, qui les a fait inscrire :
 * la quinzième était celle de la veille.
 */
export function DeliveryStageCard({ item, onOpen, onResumeDraft, onDiscardDraft, onTrack }) {
  const stage = item.stage || 'pending';
  const meta = stageMeta(stage);
  const isDraft = stage === 'draft';
  const sentence = stageSentence(item);
  const distance = formatDistance(item.distance_km);

  return (
    <div
      className="flex flex-col gap-2.5 rounded-2xl border border-border bg-white p-4 transition hover:shadow-md"
      style={{ borderLeft: `4px solid ${meta.color}` }}
    >
      <button
        type="button"
        onClick={() => (isDraft ? onResumeDraft(item) : onOpen(item))}
        className="flex cursor-pointer flex-col gap-2.5 text-left"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
            <span aria-hidden>🕑</span>
            <span className="font-medium">{formatRequestedAt(item.created_at)}</span>
            {item.short_code ? <span className="text-muted/70">#{item.short_code}</span> : null}
          </p>
          <span
            className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold"
            style={{ backgroundColor: meta.bg, color: meta.color }}
          >
            {meta.label}
          </span>
        </div>

        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="flex items-start gap-2 text-[13.5px] font-semibold leading-[19px] text-navy">
            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-emerald" />
            <span>{item.pickup_address || 'Départ non renseigné'}</span>
          </p>
          <span className="ml-[3px] h-2.5 w-px bg-border" />
          <p className="flex items-start gap-2 text-[13.5px] font-semibold leading-[19px] text-navy">
            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-navy" />
            <span>{item.dropoff_address || 'Arrivée non renseignée'}</span>
          </p>
        </div>

        <DeliveryProgressBar stage={stage} />
      </button>

      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-baseline gap-2">
          {item.price_amount ? (
            <span className="text-[15px] font-bold text-emerald">
              {formatGnf(Number(item.price_amount))}
            </span>
          ) : null}
          {distance ? <span className="text-xs text-muted">{distance}</span> : null}
        </div>
        {item.deliverer_name ? (
          <p className="flex min-w-0 items-center gap-1.5 text-xs text-navy">
            <span aria-hidden>🛵</span>
            <span className="truncate font-medium">{item.deliverer_name}</span>
            {item.deliverer_phone ? (
              <a
                href={`tel:${item.deliverer_phone}`}
                className="shrink-0 text-emerald hover:opacity-80"
                aria-label={`Appeler ${item.deliverer_name}`}
                title={`Appeler ${item.deliverer_name}`}
              >
                📞
              </a>
            ) : null}
          </p>
        ) : null}
      </div>

      {sentence.text ? (
        <div>
          <p className="text-[12.5px] font-semibold" style={{ color: meta.color }}>
            {sentence.text}
          </p>
          {sentence.detail ? <p className="text-[11.5px] text-muted">{sentence.detail}</p> : null}
        </div>
      ) : null}

      {stage === 'in_transit' ? (
        <button
          type="button"
          onClick={() => onTrack(item)}
          className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald py-2.5 text-[13px] font-semibold text-white hover:opacity-90"
        >
          <span aria-hidden>📍</span> Suivre la livraison en direct
        </button>
      ) : null}

      {isDraft ? (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onResumeDraft(item)}
            className="flex-1 cursor-pointer rounded-xl bg-light-gray py-2.5 text-[13px] font-semibold text-navy hover:opacity-90"
          >
            Reprendre
          </button>
          <button
            type="button"
            onClick={() => onDiscardDraft(item)}
            className="cursor-pointer text-danger hover:opacity-80"
            aria-label="Supprimer ce brouillon"
            title="Supprimer ce brouillon"
          >
            🗑️
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Une ligne de l'étape Livrée (§8.3) : départ → arrivée, distance, prix, et un
 * badge **Payée** ou **Non payée**.
 *
 * **Ni regroupement par jour ni montant total** : la spécification les laisse
 * au back-office. Ici la question n'est pas « combien ce jour-là » mais
 * « celle-ci, est-elle réglée ? » — c'est l'appel qui revenait le plus souvent
 * au standard. Une course annulée ne porte aucun badge de paiement.
 */
export function DeliveredDeliveryRow({ item, onOpen }) {
  const stage = item.stage || 'delivered';
  const meta = stageMeta(stage);
  const paid = item.payment_status === 'paid';
  const distance = formatDistance(item.distance_km);
  const cancelled = stage === 'cancelled';

  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-border bg-white px-4 py-2.5 text-left transition hover:shadow-md"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11.5px] text-muted">
          {item.pickup_address || 'Départ non renseigné'} →
        </p>
        <p className="text-[13px] font-semibold leading-[18px] text-navy">
          {item.dropoff_address || 'Arrivée non renseignée'}
        </p>
        {/* `flex-wrap` et non `truncate` : un prix guinéen fait onze
            caractères, et serré contre la distance il se coupait au milieu
            (« 21 934 220 » sur deux lignes). Il passe dessous plutôt que
            d'être tronqué — c'est le chiffre qu'on vient lire. */}
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-muted">
          <span style={{ color: meta.color }} aria-hidden>
            {cancelled ? '✕' : '✓'}
          </span>
          <span className="truncate">
            {meta.label}
            {distance ? ` · ${distance}` : ''}
          </span>
          {item.price_amount ? (
            <span className="whitespace-nowrap font-bold text-navy">
              {formatGnf(Number(item.price_amount))}
            </span>
          ) : null}
        </p>
      </div>
      {cancelled ? null : (
        <span
          className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold"
          style={
            paid
              ? { backgroundColor: '#DCFCE7', color: '#16A34A' }
              : { backgroundColor: '#FEE2E2', color: '#DC2626' }
          }
        >
          {paid ? 'Payée' : 'Non payée'}
        </span>
      )}
    </button>
  );
}
