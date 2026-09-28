// src/hooks/useSidebarPersistence.ts
import { useEffect, useState } from 'react';

const SIDEBAR_COOKIE_NAME = 'sidebar_state';
const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 7; // 7 días

export function useSidebarPersistence() {
  const [defaultOpen, setDefaultOpen] = useState(true);
  const [isLoaded, setIsLoaded] = useState(false);

  // Leer el estado persistido del sidebar desde cookies al cargar
  useEffect(() => {
    if (typeof document !== 'undefined') {
      const cookie = document.cookie
        .split('; ')
        .find(row => row.startsWith(`${SIDEBAR_COOKIE_NAME}=`));
      
      if (cookie) {
        const value = cookie.split('=')[1];
        setDefaultOpen(value === 'true');
      }
      setIsLoaded(true);
    }
  }, []);

  // Función para guardar el estado en cookie
  const saveState = (open: boolean) => {
    if (typeof document !== 'undefined') {
      document.cookie = `${SIDEBAR_COOKIE_NAME}=${open}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`;
    }
  };

  return {
    defaultOpen,
    isLoaded,
    saveState,
  };
}