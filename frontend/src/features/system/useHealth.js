import { useCallback, useEffect, useState } from 'react';
import { apiGet } from '../../api/client.js';

const CHECKING = { api: 'checking', database: 'checking' };

export function useHealth() {
  const [health, setHealth] = useState(CHECKING);

  const check = useCallback(async () => {
    setHealth(CHECKING);
    try {
      setHealth(await apiGet('/health'));
    } catch (error) {
      // A 503 still has a body saying which part is down.
      setHealth(error.body?.api ? error.body : { api: 'down', database: 'down' });
    }
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  return { health, check };
}
