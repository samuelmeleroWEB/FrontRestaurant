import { useId, useImperativeHandle, useRef } from 'react';
import { LogOut } from 'lucide-react';
import styles from './Sidebar.module.css';

export default function LogoutDialog({ ref, demo, onConfirm }) {
  const titleId = useId();
  const descriptionId = useId();
  const dialog = useRef(null);
  const opener = useRef(null);

  useImperativeHandle(ref, () => ({
    open(button) {
      opener.current = button;
      dialog.current.showModal();
    },
  }), []);

  return (
    <dialog ref={dialog} className={styles.logoutDialog}
      aria-labelledby={titleId} aria-describedby={descriptionId}
      onClose={() => {
        if (!dialog.current.open) opener.current?.focus({ preventScroll: true });
      }}>
      <LogOut className={styles.logoutIcon} size={22} aria-hidden="true" />
      <h2 id={titleId}>¿Cerrar sesión?</h2>
      <p id={descriptionId}>{demo
        ? 'Volverás a la pantalla de inicio y se borrarán los cambios de la demostración en esta pestaña.'
        : 'Volverás a la pantalla de inicio de sesión. Tendrás que identificarte de nuevo para acceder a tu cuenta.'}</p>
      <div className={styles.logoutActions}>
        <button type="button" autoFocus onClick={() => dialog.current.close()}>Cancelar</button>
        <button type="button" className={styles.confirmLogout} onClick={() => {
          dialog.current.close();
          onConfirm();
        }}>Cerrar sesión</button>
      </div>
    </dialog>
  );
}
