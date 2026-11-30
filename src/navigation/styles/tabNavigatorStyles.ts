import { Platform } from 'react-native';

/** Dimensions de la barre d'onglets flottante */
export const TAB_BAR_HEIGHT = 72;
export const TAB_BAR_MARGIN_BOTTOM = 6;
export const TAB_BAR_MARGIN_HORIZONTAL = 12;
/** Dépassement du bouton caméra au-dessus de la barre */
export const TAB_BAR_CAMERA_OVERHANG = 22;

/**
 * Distance entre la barre et le bas de l'écran.
 * La barre descend dans la zone de la barre d'accueil (iPhone, gestes Android),
 * mais reste au-dessus des 3 boutons Android (zone plus haute).
 */
export function getTabBarBottom(insetBottom: number): number {
  if (Platform.OS === 'android' && insetBottom > 32) return insetBottom;
  const overlap = Platform.OS === 'ios' ? 20 : 12;
  return Math.max(TAB_BAR_MARGIN_BOTTOM, insetBottom - overlap);
}
