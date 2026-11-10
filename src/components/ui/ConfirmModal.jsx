import { AppButton } from './AppButton';
import { AppModal } from './AppModal';

/** Confirmation avant une action irréversible ou visible des acheteurs. */
export function ConfirmModal({ visible, title, message, confirmText = 'Confirmer', destructive, busy, onConfirm, onClose }) {
  return (
    <AppModal visible={visible} onClose={onClose} title={title}>
      <p className="text-sm text-muted">{message}</p>
      <div className="flex gap-2 mt-5">
        <AppButton label="Annuler" variant="ghost" className="flex-1" onPress={onClose} disabled={busy} />
        <AppButton
          label={confirmText}
          variant={destructive ? 'danger' : 'primary'}
          className="flex-1"
          loading={busy}
          onPress={onConfirm}
        />
      </div>
    </AppModal>
  );
}
