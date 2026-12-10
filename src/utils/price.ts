/**
 * Version de test sur le Play Store : aucun contenu numérique n'est vendu (Google impose alors son
 * propre paiement). Les guides payants n'affichent ni prix ni bouton d'achat. Les produits du marché,
 * qui sont des biens physiques, gardent leur prix.
 */
export const SHOW_PRICES: boolean = false;

export function formatPrice(price: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'XOF',
    minimumFractionDigits: 0,
  }).format(price);
}
