import { createContext, useContext } from 'react';

export const ReadyOrdersContext = createContext(null);
export const useReadyOrders = () => useContext(ReadyOrdersContext);
