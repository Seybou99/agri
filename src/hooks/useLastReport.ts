import { useState, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { loadLastReport, type LastReportSnapshot } from '@services/lastReportStorage';

export function useLastReport() {
  const [report, setReport] = useState<LastReportSnapshot | null>(null);
  // Vrai au premier chargement seulement : au retour sur l'écran, l'ancienne valeur reste affichée.
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const data = await loadLastReport();
    setReport(data);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  return { report, loading, refresh };
}
