/**
 * Déconnexion avec « Changer de compte » — koumi-pay useLogoutMenu +
 * AccountSwitcherModal. Liste les comptes déjà connectés dans ce navigateur
 * (numéro masqué) ; en choisir un déconnecte et pré-remplit la connexion.
 */
import { useCallback, useState } from 'react';
import { AppButton, AppModal } from '../ui';
import { useAuth } from '../../contexts/AuthContext';
import { getRecentAccounts, maskAccountPhone, setPendingPrefillPhone } from '../../utils/accountHistory';

export function useLogoutMenu() {
  const { user, logout } = useAuth();
  const [mode, setMode] = useState(null); // null | 'confirm' | 'switch'

  const requestLogout = useCallback(() => setMode('confirm'), []);
  const close = useCallback(() => setMode(null), []);

  const switchTo = useCallback(
    (phone) => {
      setPendingPrefillPhone(phone);
      setMode(null);
      logout();
    },
    [logout]
  );

  const accounts = mode === 'switch' ? getRecentAccounts().filter((a) => a.phone !== user?.phone) : [];

  const dialog = (
    <>
      <AppModal visible={mode === 'confirm'} onClose={close} title="Déconnexion">
        <p className="text-sm text-muted">Quitter cette session Koumi Pay ?</p>
        <div className="flex flex-col gap-2 mt-5">
          <AppButton label="Déconnexion" variant="danger" onPress={() => switchTo('')} />
          <AppButton label="Changer de compte" variant="secondary" onPress={() => setMode('switch')} />
          <AppButton label="Annuler" variant="ghost" onPress={close} />
        </div>
      </AppModal>
      <AppModal visible={mode === 'switch'} onClose={close} title="Changer de compte">
        {accounts.length === 0 ? (
          <p className="text-sm text-muted mb-4">Aucun autre compte enregistré dans ce navigateur pour le moment.</p>
        ) : (
          <div className="flex flex-col gap-2 mb-4">
            {accounts.map((account) => (
              <button
                key={account.phone}
                type="button"
                onClick={() => switchTo(account.phone)}
                className="flex items-center gap-3 text-left border border-border rounded-xl px-3 py-2.5 hover:bg-light-gray cursor-pointer"
              >
                <span className="size-9 rounded-full bg-success-bg flex items-center justify-center" aria-hidden>
                  👤
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-navy truncate">
                    {account.shopName || account.displayName || maskAccountPhone(account.phone)}
                  </span>
                  <span className="block text-xs text-muted">{maskAccountPhone(account.phone)}</span>
                </span>
                <span className="text-muted">›</span>
              </button>
            ))}
          </div>
        )}
        <AppButton label="Se connecter avec un autre numéro" variant="secondary" className="w-full" onPress={() => switchTo('')} />
      </AppModal>
    </>
  );

  return { requestLogout, dialog };
}
