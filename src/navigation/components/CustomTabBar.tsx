/**
 * Barre d'onglets flottante : 4 onglets nommés et le bouton caméra au centre.
 */
import React, { useEffect, useState } from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { colors } from '@theme';
import { PressableScale } from '@components/common/PressableScale';
import type { AppNavigationProp } from '@navigation/AppNavigator';
import {
  TAB_BAR_HEIGHT,
  getTabBarBottom,
  TAB_BAR_MARGIN_HORIZONTAL,
} from '../styles/tabNavigatorStyles';
import { CameraIcon } from './TabIcons';

export const CustomTabBar: React.FC<BottomTabBarProps> = ({ state, descriptors, navigation }) => {
  const insets = useSafeAreaInsets();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  if (keyboardOpen) return null;

  const tabs = state.routes.map((route, index) => {
    const { options } = descriptors[route.key];
    const focused = state.index === index;
    const color = focused ? colors.primary : colors.gray[600];
    const iconColor = focused ? colors.onAccent : colors.gray[600];
    const label = typeof options.tabBarLabel === 'string' ? options.tabBarLabel : route.name;

    const onPress = () => {
      const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
    };

    return (
      <PressableScale
        key={route.key}
        style={styles.tab}
        scaleTo={0.92}
        onPress={onPress}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
      >
        <View style={[styles.iconCircle, focused && styles.iconCircleOn]}>
          {options.tabBarIcon?.({ focused, color: iconColor, size: 22 })}
        </View>
        <Text style={[styles.label, { color }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
          {label}
        </Text>
      </PressableScale>
    );
  });

  const camera = (
    <View key="camera" style={styles.cameraSlot}>
      <PressableScale
        style={styles.camera}
        scaleTo={0.92}
        onPress={() => (navigation.getParent() as AppNavigationProp | undefined)?.navigate('PlantDisease')}
        accessibilityLabel="Photographier une plante malade"
      >
        <CameraIcon color={colors.accent} size={30} />
      </PressableScale>
    </View>
  );

  const middle = Math.ceil(tabs.length / 2);

  return (
    <View
      style={[styles.wrapper, { paddingBottom: getTabBarBottom(insets.bottom) }]}
      pointerEvents="box-none"
    >
      <View style={styles.bar}>
        {tabs.slice(0, middle)}
        {camera}
        {tabs.slice(middle)}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: TAB_BAR_MARGIN_HORIZONTAL,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: TAB_BAR_HEIGHT,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.97)',
    shadowColor: colors.onAccent,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 12,
  },
  tab: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center', gap: 2 },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleOn: { backgroundColor: colors.accent },
  label: { fontSize: 12, fontWeight: '600' },
  cameraSlot: { flex: 1, alignItems: 'center' },
  camera: {
    width: 68,
    height: 68,
    marginTop: -40,
    borderRadius: 34,
    borderWidth: 4,
    borderColor: colors.white,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 14,
  },
});
