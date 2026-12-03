import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from '../api/axios';
import styles from './DemoControls.module.css';

export default function DemoTutorial({ table, role, changeProfile, onClose, onRestart }) {
  const navigate = useNavigate();
  const tablePath = `/mesas/${table._id}`;
  const [opening, setOpening] = useState(null);
  const [orderId, setOrderId] = useState(null);
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const complete = order?.status === 'cerrado';

  useEffect(() => {
    if (complete) return;
    const request = new AbortController();
    let timer;
    async function readProgress() {
      try {
        if (orderId) {
          const { data } = await axios.get(`/orders/${orderId}`, { signal: request.signal });
          if (!request.signal.aborted) setOrder(data);
        } else if (role === 'camarero') {
          const { data } = await axios.get(`/tables/${table._id}`, { signal: request.signal });
          if (!request.signal.aborted) {
            setOpening(data.opening?._id ?? null);
            if (data.opening?.order) setOrderId(data.opening.order);
          }
        }
        if (!request.signal.aborted) setError('');
      } catch {
        if (!request.signal.aborted) setError('No se pudo leer la comanda del tutorial. Puedes reiniciar el recorrido.');
      } finally {
        if (!request.signal.aborted) timer = window.setTimeout(readProgress, 650);
      }
    }
    void readProgress();
    return () => { request.abort(); window.clearTimeout(timer); };
  }, [complete, orderId, role, table._id]);

  const pending = order && ['pendiente', 'cocinando'].includes(order.status);
  const step = complete ? 6 : order?.status === 'servido' ? 5 : order?.status === 'listo' ? 4
    : pending ? 3 : opening ? 2 : 1;
  const steps = [
    { role: 'camarero', path: tablePath, action: 'Ir a la mesa', text: 'Pulsa Abrir mesa y confirma la apertura.' },
    { role: 'camarero', path: tablePath, action: 'Ir a la mesa',
      text: 'Abre Nueva comanda, añade un plato que pase por cocina y una bebida. En el resumen puedes añadir observaciones antes de enviar.' },
    { role: 'cocina', path: '/cocina', action: 'Ir a cocina',
      text: 'Busca la mesa en cocina. Pulsa Iniciar y después Marcar listo en cada plato.' },
    { role: 'camarero', path: tablePath, action: 'Ir a la mesa',
      text: 'Abre Ver comanda. Pulsa Confirmar servicio en cada producto que quede listo.' },
    { role: 'admin', path: tablePath, action: 'Ir a la cuenta',
      text: 'Abre Ver cuenta interna, selecciona un método de pago y confirma el cobro simulado.' },
    { role: 'admin', path: '/ventas', action: 'Ver ventas',
      text: 'La venta está registrada y la mesa vuelve a estar libre.' },
  ];
  const current = steps[step - 1];

  return (
    <section className={styles.guide} aria-label="Tutorial de servicio">
      <p role="status"><strong>Paso {step} de 6 · Mesa {table.number}</strong> {current.text}</p>
      {error && <p role="alert">{error}</p>}
      <div className={styles.actions}>
        <button type="button" onClick={() => {
          if (current.role === role) navigate(current.path);
          else changeProfile(current.role, current.path);
        }}>
          {current.role === role ? current.action : `Cambiar a ${{ camarero: 'camarero', cocina: 'cocinero', admin: 'administrador' }[current.role]}`}
        </button>
        <button type="button" onClick={onRestart}>Reiniciar tutorial</button>
        <button type="button" onClick={onClose}>{step === 1 ? 'Omitir tutorial' : 'Cerrar tutorial'}</button>
      </div>
    </section>
  );
}
