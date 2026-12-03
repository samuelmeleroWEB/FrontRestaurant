import axios from 'axios';

export const demoOnly = import.meta.env.VITE_DEMO_ONLY === 'true';

const instance = axios.create({
  baseURL: demoOnly ? undefined : import.meta.env.VITE_API_URL,
  withCredentials: !demoOnly,
  ...(demoOnly && { adapter: async () => { throw new Error('Selecciona un perfil de demostración.'); } }),
});

export const isInvalidSession = (error) =>
  error.response?.status === 401 && error.response.data?.code === 'SESSION_INVALID';

export default instance;
