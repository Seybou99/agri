import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isBuyerApp } from '@config/appVariant';
import {
  TAB_BAR_CAMERA_OVERHANG,
  TAB_BAR_HEIGHT,
  getTabBarBottom,
} from './styles/tabNavigatorStyles';

/**
 * Hauteur à laisser libre en bas d'un écran d'onglet pour la barre flottante.
 * L'app acheteur utilise la barre standard, qui ne recouvre rien.
 */
export function useTabBarSpace(): number {
  const insets = useSafeAreaInsets();
  if (isBuyerApp()) return 0;
  return getTabBarBottom(insets.bottom) + TAB_BAR_HEIGHT + TAB_BAR_CAMERA_OVERHANG;
}
