/** Hooks d'alerte du module Clients (équivalents web de `showAlert`). */
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertModal } from './components';

/** État + rendu d'une alerte : `const alert = useAlert(); alert.show(...)`. */
export function useAlert() {
  const [state, setState] = useState(null);
  const show = useCallback((title, message, actions) => setState({ title, message, actions }), []);
  const close = useCallback(() => setState(null), []);
  const node = (
    <AlertModal
      visible={Boolean(state)}
      title={state?.title}
      message={state?.message}
      actions={state?.actions}
      onClose={close}
    />
  );
  return { show, close, node };
}

/** Alerte « Solde SMS insuffisant » avec le bouton « Recharger ». */
export function useSmsInsufficientAlert(showDialog) {
  const navigate = useNavigate();
  return useCallback(() => {
    showDialog(
      'Solde SMS insuffisant',
      'Votre solde SMS est à 0. Rechargez vos SMS pour envoyer ce message.',
      [
        { label: 'Recharger', onPress: () => navigate('/sms/recharge') },
        { label: 'Plus tard', variant: 'ghost' },
      ]
    );
  }, [navigate, showDialog]);
}

