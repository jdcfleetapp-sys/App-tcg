import Ionicons from '@expo/vector-icons/Ionicons'
import { Tabs } from 'expo-router'
import type { ComponentProps } from 'react'
import { useTheme } from '../../theme/useTheme'

type IconName = ComponentProps<typeof Ionicons>['name']

/** Cinco pestañas. Perfil se abre desde el avatar del encabezado. */
const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'index', title: 'Explorar', icon: 'search' },
  { name: 'carpetas', title: 'Carpetas', icon: 'folder-open-outline' },
  { name: 'escanear', title: 'Escanear', icon: 'scan-outline' },
  { name: 'cambios', title: 'Cambios', icon: 'swap-horizontal-outline' },
  { name: 'mercado', title: 'Mercado', icon: 'storefront-outline' },
]

export default function TabLayout() {
  const { colors } = useTheme()
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accentText,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: { backgroundColor: colors.bgSubtle, borderTopColor: colors.borderSubtle },
        sceneStyle: { backgroundColor: colors.bgBase },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{ title: tab.title, tabBarIcon: ({ color, size }) => <Ionicons name={tab.icon} color={typeof color === 'string' ? color : undefined} size={size} /> }}
        />
      ))}
    </Tabs>
  )
}
