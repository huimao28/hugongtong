import { StyleSheet, View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { useTheme } from '../state/ThemeProvider'

/**
 * 清透湖蓝底：三段柔和渐变（浅色 #EDF4FB → #F5F8FC → #F3F6FA / 深色 #111A24 → #0D131A → #0B1016）。
 * 旧的墨晕与「湖工」水印已闲置。
 */
export function AmbientBackground() {
  const { colors } = useTheme()
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, overflow: 'hidden' }]}
    >
      <LinearGradient
        colors={colors.canvas}
        locations={[0, 0.46, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  )
}
