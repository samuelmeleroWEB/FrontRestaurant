import { useRef, useState } from 'react';
import axios from '../../api/axios';
import { pollInterval } from '../../utils/usePolling';

export default function useKitchenPreparation(refresh, onUpdated) {
  const [preparingLine, setPreparingLine] = useState(null);
  const [preparationFeedback, setPreparationFeedback] = useState(null);
  const mutating = useRef(false);

  async function prepareLine(orderId, lineId, status) {
    if (mutating.current) return;
    mutating.current = true;
    setPreparingLine(lineId);
    setPreparationFeedback(null);
    try {
      const { data: updated } = await axios.patch(`/orders/${orderId}/items/${lineId}/status`, { status },
        { timeout: pollInterval });
      onUpdated(updated);
      setPreparationFeedback({ message: updated.status === 'listo' ? 'Pedido listo.' :
        status === 'listo' ? 'Plato listo.' : 'Preparación iniciada.' });
    } catch (error) {
      setPreparationFeedback({ error: error.response?.data?.message || 'No se pudo actualizar la preparación' });
      if ([404, 409].includes(error.response?.status)) refresh(true);
    } finally {
      mutating.current = false;
      setPreparingLine(null);
    }
  }

  return { prepareLine, preparingLine, preparationFeedback };
}
