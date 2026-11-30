/** Verdict en clair à partir du score /10 (mêmes seuils que matchingEngine). */
export function getVerdict(score: number): { label: string; percent: number } {
  const percent = Math.round(Math.max(0, Math.min(10, score)) * 10);
  if (score >= 8) return { label: 'Très bon choix', percent };
  if (score >= 6.5) return { label: 'Bon choix', percent };
  if (score >= 5) return { label: 'Possible, avec précautions', percent };
  return { label: 'Peu adapté', percent };
}
