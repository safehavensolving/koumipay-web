/**
 * Assistant vocal de vente — portage de
 * koumi-pay/src/components/sales/VoiceSaleAssistant.js (cahier du 2 déc. 2026).
 *
 * Quatre temps, dans cet ordre :
 *   1. le vendeur dicte (micro du navigateur) ou écrit sa phrase ;
 *   2. le serveur KOUMI fait comprendre la phrase à l'IA ;
 *   3. le code cherche chaque produit — stock, puis services, sinon saisie
 *      libre — et affiche sa pastille (`voiceSale.js`, identique au mobile) ;
 *   4. le vendeur vérifie, choisit quand plusieurs fiches correspondent, et
 *      remplit l'écran.
 *
 * Rien n'est enregistré ici : c'est « Créer la vente » qui enregistre (R12).
 *
 * `target="facturation"` (koumi-pay, 14 déc. 2026) : la même dictée remplit la
 * facture / proforma rapide. Le micro s'ouvre dès l'ouverture, et dès que l'IA
 * a compris au moins une ligne, le formulaire est rempli sans écran de
 * vérification — le document n'est créé que lorsque le vendeur le valide.
 * Sans `target`, le comportement de la vente rapide est inchangé.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatGnf } from '../../../utils/money';
import { AI_ERROR_CODES, understandSpokenSale } from '../api';
import { ETAT, buildLinesFromVoice, choisirFiche } from '../voiceSale';
import { dictationErrorMessage, isDictationAvailable, startDictation } from '../speechDictation';

const DOCUMENT_LABELS = { vente: 'Vente', facture: 'Facture', devis: 'Devis' };

const PASTILLES = {
  stock: { texte: 'Stock', className: 'bg-[#DCFCE7] text-[#15803D] border-[#86EFAC]' },
  catalogue: { texte: 'Service · catalogue', className: 'bg-[#DBEAFE] text-[#1D4ED8] border-[#93C5FD]' },
  libre: { texte: 'Service · saisie libre', className: 'bg-[#FEF3C7] text-[#B45309] border-[#FCD34D]' },
};

const COULEURS_ETAT = {
  [ETAT.OK]: { carte: 'bg-[#F0FDF4] border-[#86EFAC]', encre: 'text-[#15803D]', icone: '✓' },
  [ETAT.VERIFIER]: { carte: 'bg-[#FFFBEB] border-[#FCD34D]', encre: 'text-[#B45309]', icone: '⚠' },
  [ETAT.MANQUANT]: { carte: 'bg-[#FEF2F2] border-[#FCA5A5]', encre: 'text-[#B91C1C]', icone: '⊘' },
};

function Waveform({ actif }) {
  return (
    <div className="flex items-center justify-center gap-1 h-12" aria-hidden>
      {[...Array(13)].map((_, i) => (
        <span
          key={i}
          className={`w-1 rounded-full bg-emerald ${actif ? 'animate-pulse' : ''}`}
          style={{
            height: actif ? `${12 + ((i * 37) % 30)}px` : '6px',
            animationDelay: `${(i * 90) % 700}ms`,
            transition: 'height 300ms',
          }}
        />
      ))}
    </div>
  );
}

function CarteLigne({ ligne, onChoisir }) {
  const teinte = COULEURS_ETAT[ligne.voice.etat];
  const pastille = PASTILLES[ligne.voice.source] || PASTILLES.libre;
  const montant = ligne.qty && ligne.unitPrice ? Number(ligne.qty) * Number(ligne.unitPrice) : null;

  return (
    <div className={`rounded-xl border p-3 ${teinte.carte}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-navy">{ligne.label || ligne.voice.produitDit}</p>
        <span className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${pastille.className}`}>
          {pastille.texte}
        </span>
      </div>
      {ligne.voice.texteDit ? <p className="text-xs italic text-muted mt-0.5">« {ligne.voice.texteDit} »</p> : null}
      {ligne.voice.raisons.map((raison, i) => (
        <p key={i} className={`text-[11px] mt-0.5 ${teinte.encre}`}>
          {teinte.icone} {raison}
        </p>
      ))}
      {/* R5 : plusieurs fiches correspondent, le vendeur choisit. */}
      {ligne.voice.choix.length > 1 ? (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {ligne.voice.choix.map((choix) => {
            const actif = ligne.productId === choix.id;
            return (
              <button
                key={choix.id}
                type="button"
                onClick={() => onChoisir(ligne.id, choix.id)}
                className={`text-xs px-2.5 py-1 rounded-full border cursor-pointer ${
                  actif ? 'bg-emerald border-emerald text-white' : 'bg-white border-border text-navy hover:bg-light-gray'
                }`}
              >
                {choix.label}
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="flex justify-between mt-2 text-sm">
        <span className="text-muted">
          {ligne.qty || '?'} × {ligne.unitPrice ? formatGnf(Number(ligne.unitPrice)) : '?'}
        </span>
        <span className="font-bold text-navy">{montant ? formatGnf(montant) : '—'}</span>
      </div>
    </div>
  );
}

export function VoiceSaleAssistant({ visible, onClose, onApply, products, target = 'vente', documentType = 'invoice' }) {
  const isInvoice = target === 'facturation';
  const saisieMain = isInvoice ? 'facture' : 'vente';
  const [phase, setPhase] = useState('idle'); // idle | listening | thinking | review
  const [transcript, setTranscript] = useState('');
  const [comprehension, setComprehension] = useState(null);
  const [lignes, setLignes] = useState([]);
  const [erreur, setErreur] = useState('');
  const dictationRef = useRef(null);
  const transcriptRef = useRef('');
  const phaseRef = useRef('idle');
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const autoStartedRef = useRef(false);
  const canDictate = isDictationAvailable();

  const goPhase = (next) => {
    phaseRef.current = next;
    setPhase(next);
  };

  // Remise à zéro à la fermeture.
  useEffect(() => {
    if (visible) return;
    dictationRef.current?.abort();
    dictationRef.current = null;
    goPhase('idle');
    setTranscript('');
    transcriptRef.current = '';
    setComprehension(null);
    setLignes([]);
    setErreur('');
    autoStartedRef.current = false;
  }, [visible]);

  useEffect(() => () => dictationRef.current?.abort(), []);

  const analyser = useCallback(
    async (phrase) => {
      const propre = (phrase || '').trim();
      if (!propre) {
        goPhase('idle');
        setErreur('Dictez ou saisissez une phrase avant de lancer l’analyse.');
        return;
      }
      setTranscript(propre);
      goPhase('thinking');
      setErreur('');
      try {
        const vu = await understandSpokenSale(propre);
        if (!visibleRef.current) return;
        const { lignes: construites } = buildLinesFromVoice(vu, products);
        if (isInvoice && construites.length) {
          // Dans la facturation, la dictée remplit directement le formulaire.
          // Le document n'est créé que lorsque le vendeur le valide ensuite.
          onApply({ lignes: construites, comprehension: vu });
          onClose();
          return;
        }
        setComprehension(vu);
        setLignes(construites);
        goPhase('review');
      } catch (e) {
        goPhase('idle');
        const connu = Object.values(AI_ERROR_CODES).includes(e?.firstCode);
        setErreur(
          connu && e.message
            ? e.message
            : e?.message || `Impossible d'analyser la dictée. Réessayez, ou saisissez la ${saisieMain} à la main.`
        );
      }
    },
    [products, isInvoice, saisieMain, onApply, onClose]
  );

  const basculerMicro = useCallback(() => {
    if (phaseRef.current === 'listening') {
      dictationRef.current?.stop();
      return;
    }
    setErreur('');
    setTranscript('');
    transcriptRef.current = '';
    setComprehension(null);
    setLignes([]);
    const session = startDictation({
      onText: (text) => {
        transcriptRef.current = text;
        setTranscript(text);
      },
      onError: (code) => {
        const message = dictationErrorMessage(code);
        dictationRef.current = null;
        goPhase('idle');
        if (message) setErreur(message);
      },
      onEnd: () => {
        dictationRef.current = null;
        // `end` peut suivre une erreur : on n'analyse qu'une écoute en cours.
        if (phaseRef.current !== 'listening') return;
        analyser(transcriptRef.current);
      },
    });
    if (session) {
      dictationRef.current = session;
      goPhase('listening');
    } else {
      setErreur(`La dictée n'a pas pu démarrer. Écrivez la phrase, ou saisissez la ${saisieMain} à la main.`);
    }
  }, [analyser, saisieMain]);

  // Facturation : le micro s'ouvre de lui-même, une fois par ouverture.
  useEffect(() => {
    if (!visible || !isInvoice || autoStartedRef.current || !isDictationAvailable()) return;
    autoStartedRef.current = true;
    basculerMicro();
  }, [visible, isInvoice, basculerMicro]);

  const choisir = useCallback(
    (ligneId, ficheId) => {
      setLignes((prev) => prev.map((l) => (l.id === ligneId ? choisirFiche(l, ficheId, products) : l)));
    },
    [products]
  );

  if (!visible) return null;

  const bloquant = lignes.some((l) => l.voice.etat === ETAT.MANQUANT);
  const totalEstime = lignes.reduce((s, l) => s + Number(l.qty || 0) * Number(l.unitPrice || 0), 0);
  const sousTitre = {
    idle: isInvoice ? 'Parlez pour remplir le document' : 'Dites ou écrivez votre vente',
    listening: isInvoice ? 'Dictez les lignes du document' : 'À l’écoute…',
    thinking: "L'IA comprend la demande",
    review: "L'IA a cherché : stock, puis services",
  }[phase];
  // Facturation : une « vente » dictée devient le document en cours de saisie.
  const documentLabel =
    isInvoice && comprehension?.document === 'vente'
      ? documentType === 'proforma'
        ? 'Proforma'
        : 'Facture'
      : DOCUMENT_LABELS[comprehension?.document] || (isInvoice ? 'Facture' : 'Vente');

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-navy w-full sm:max-w-xl rounded-t-2xl sm:rounded-2xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        <div className="px-5 pt-4 pb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white">{isInvoice ? '🎙️ Nouvelle facture/proforma' : '🎙️ Dicter la vente'}</h2>
            <p className="text-xs text-[#94A3B8]">{sousTitre}</p>
          </div>
          <button type="button" onClick={onClose} className="text-white/70 hover:text-white cursor-pointer" aria-label="Fermer">
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto bg-[#F8FAFC] rounded-t-2xl p-4 flex flex-col gap-3">
          {phase === 'idle' || phase === 'listening' ? (
            <div className="flex flex-col items-center gap-3 py-2">
              {canDictate ? (
                <>
                  <button
                    type="button"
                    onClick={basculerMicro}
                    className={`size-16 rounded-full flex items-center justify-center text-2xl text-white cursor-pointer shadow-lg ${
                      phase === 'listening' ? 'bg-[#DC2626] ring-8 ring-emerald/25 animate-pulse' : 'bg-emerald hover:bg-emerald/90'
                    }`}
                    aria-label={phase === 'listening' ? 'Arrêter la dictée' : 'Dicter'}
                  >
                    🎤
                  </button>
                  <p className="text-sm font-semibold text-muted">
                    {phase === 'listening' ? 'À l’écoute… cliquez de nouveau pour arrêter.' : 'Cliquez pour dicter, ou écrivez votre phrase'}
                  </p>
                  <Waveform actif={phase === 'listening'} />
                </>
              ) : (
                <p className="text-sm text-muted text-center">
                  Ce navigateur ne sait pas dicter (essayez Chrome ou Edge). Écrivez votre phrase : l’analyse est la même.
                </p>
              )}
              <div className="w-full bg-white border border-border rounded-xl p-3">
                <p className="text-[11px] font-semibold uppercase text-muted mb-1">
                  {phase === 'listening' ? 'Phrase transcrite' : 'Votre phrase'}
                </p>
                {phase === 'listening' ? (
                  <p className="text-sm text-navy min-h-12">{transcript ? `« ${transcript} »` : '…'}</p>
                ) : (
                  <>
                    <textarea
                      value={transcript}
                      onChange={(e) => {
                        transcriptRef.current = e.target.value;
                        setTranscript(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) analyser(transcript);
                      }}
                      rows={3}
                      placeholder={
                        isInvoice
                          ? 'Ex. Facture pour Mme Camara, 2 cahiers à 25 000 GNF'
                          : 'Ex. une Elif à 150 000, une pose perruque à 150 000 et un bonnet à 20 000'
                      }
                      className="w-full text-sm text-navy outline-none resize-none"
                    />
                    <button
                      type="button"
                      onClick={() => analyser(transcript)}
                      disabled={!transcript.trim()}
                      className="w-full mt-2 py-2.5 rounded-xl bg-emerald text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Analyser avec l’IA
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : null}

          {phase === 'thinking' ? (
            <div className="flex flex-col items-center gap-3 py-6">
              <div className="w-full bg-white border border-border rounded-xl p-3">
                <p className="text-[11px] font-semibold uppercase text-muted mb-1">Phrase transcrite</p>
                <p className="text-sm text-navy">« {transcript} »</p>
              </div>
              <span className="size-6 rounded-full border-2 border-emerald border-t-transparent animate-spin" />
              <p className="text-sm text-muted">Analyse de la phrase…</p>
            </div>
          ) : null}

          {phase === 'review' ? (
            <>
              <div className="bg-white border border-border rounded-xl p-3">
                <p className="text-[11px] font-semibold uppercase text-muted mb-1">Phrase transcrite</p>
                <p className="text-sm text-navy">« {transcript} »</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-navy text-white">
                  Document : {documentLabel}
                </span>
                {(comprehension?.ignore || []).map((mot, i) => (
                  <span key={i} className="text-xs px-2.5 py-1 rounded-full bg-light-gray text-muted line-through">
                    « {mot} » ignoré
                  </span>
                ))}
              </div>
              <p className="text-sm font-semibold text-navy">
                {lignes.length} produit{lignes.length > 1 ? 's' : ''} détecté{lignes.length > 1 ? 's' : ''}
              </p>
              {lignes.map((ligne) => (
                <CarteLigne key={ligne.id} ligne={ligne} onChoisir={choisir} />
              ))}
              {bloquant ? (
                <p className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FCA5A5] rounded-xl p-2.5">
                  ⊘ Une information manque. Remplissez l’écran, complétez les lignes en rouge, puis validez.
                </p>
              ) : null}
            </>
          ) : null}

          {erreur ? (
            <p className="text-xs text-[#B45309] bg-[#FFFBEB] border border-[#FCD34D] rounded-xl p-2.5">ℹ️ {erreur}</p>
          ) : null}
        </div>

        {phase === 'review' ? (
          <div className="bg-white border-t border-border p-4 flex flex-col gap-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted">Montant estimé</span>
              <span className="font-bold text-navy">{formatGnf(totalEstime)}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                onApply({ lignes, comprehension });
                onClose();
              }}
              className="w-full py-3 rounded-xl bg-emerald text-white font-semibold cursor-pointer hover:bg-emerald/90"
            >
              ⬇ Remplir l’écran de {isInvoice ? 'facturation' : 'vente'}
            </button>
            <button
              type="button"
              onClick={canDictate ? basculerMicro : () => goPhase('idle')}
              className="w-full py-2.5 rounded-xl border border-border text-navy text-sm font-medium cursor-pointer hover:bg-light-gray"
            >
              {canDictate ? '🎤 Redicter' : '✏️ Modifier la phrase'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
