import Ionicons from '@expo/vector-icons/Ionicons'
import { progressLabel } from '@kardexia/shared/collection/binderPricing'
import { FREE_BINDER_LIMIT, type BinderRow } from '@kardexia/shared/collection/binders'
import { useProPaywall } from '../../account/proPaywall'
import { clearFolderPreviews, folderPreviewKey, readFolderPreviews, writeFolderPreviews, type FolderPreview } from '@kardexia/shared/collection/folderPreviewCache'
import { loadFolderPreviews, mergeFolderPreviews } from '@kardexia/shared/collection/folderPreviews'
import { PRICE_LEVEL_LABEL } from '@kardexia/shared/pricing/priceLevels'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { usePlan } from '../../account/usePlan'
import { useAuth } from '../../auth/AuthProvider'
import { refreshBinders, useBinders } from '../../collection/binderStore'
import { FolderForm } from '../../components/FolderForm'
import { useGridCell } from '../../components/kit'
import { SignInPrompt } from '../../components/SignInPrompt'
import { Notice } from '../../components/ui'
import { useMoney } from '../../prefs/preferences'
import { numeric, radius, space, type } from '../../theme/tokens'
import { useTheme } from '../../theme/useTheme'

type Tile = { kind: 'folder'; binder: BinderRow } | { kind: 'new' }

export default function BindersScreen() {
  const { colors } = useTheme()
  const { session } = useAuth()
  const binders = useBinders()
  const plan = usePlan()
  const paywall = useProPaywall()
  const money = useMoney()
  const cell = useGridCell()
  const [previews, setPreviews] = useState<Map<string, FolderPreview> | null>(null)
  const [creating, setCreating] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const ids = binders.binders.map((binder) => binder.id)
  const key = folderPreviewKey(ids)
  const listRef = useRef(binders.binders)
  useEffect(() => {
    listRef.current = binders.binders
  })

  // Al volver del escáner o de una carpeta puede haber cambios: se vuelve a leer al enfocar.
  useFocusEffect(
    useCallback(() => {
      if (!session) return
      void refreshBinders()
    }, [session]),
  )

  useFocusEffect(
    useCallback(() => {
      if (!binders.bindersReady || !key) return
      const cached = readFolderPreviews(key)
      if (cached) {
        setPreviews(cached)
        return
      }
      let active = true
      loadFolderPreviews(listRef.current, (partial) => {
        if (active) setPreviews((current) => mergeFolderPreviews(current, partial))
      })
        .then((done) => {
          writeFolderPreviews(key, done)
          if (active) setPreviews(done)
        })
        .catch(() => undefined)
      return () => {
        active = false
      }
    }, [binders.bindersReady, key]),
  )

  if (!session) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, styles.pad, { backgroundColor: colors.bgBase }]}>
        <Text accessibilityRole="header" style={[type.display, { color: colors.textPrimary }]}>
          Carpetas
        </Text>
        <SignInPrompt lead="Inicia sesión para ver tus carpetas." />
      </SafeAreaView>
    )
  }

  const canCreate = plan.pro || binders.binders.length < FREE_BINDER_LIMIT
  const tiles: Tile[] = [...binders.binders.map((binder) => ({ kind: 'folder' as const, binder })), ...(binders.bindersReady && canCreate ? [{ kind: 'new' as const }] : [])]

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <FlatList
        data={tiles}
        numColumns={2}
        keyExtractor={(tile) => (tile.kind === 'new' ? 'new' : tile.binder.id)}
        columnWrapperStyle={styles.column}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.accentText}
            onRefresh={() => {
              setRefreshing(true)
              setPreviews(null)
              clearFolderPreviews()
              void refreshBinders().finally(() => setRefreshing(false))
            }}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[type.display, { color: colors.textPrimary }]}>
              Carpetas
            </Text>
            <Text style={[type.body, { color: colors.textSecondary }]}>Tu colección, valuada en tiempo real.</Text>
            {binders.error ? <Notice tone="error">{binders.error}</Notice> : null}
            {binders.bindersReady && !canCreate ? (
              <>
                <Notice tone="info">{`Con Free tienes hasta ${FREE_BINDER_LIMIT} carpetas. PRO no tiene límite.`}</Notice>
                <Pressable accessibilityRole="button" onPress={paywall.open}>
                  <Text style={[type.label, { color: colors.accentText }]}>Ver Kardexia PRO</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        }
        renderItem={({ item }) =>
          item.kind === 'new' ? (
            <View style={cell}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setCreating(true)}
                style={({ pressed }) => [styles.ghost, { borderColor: pressed ? colors.accentText : colors.borderSubtle }]}
              >
                <Ionicons name="add" size={28} color={colors.textSecondary} />
                <Text style={[type.label, { color: colors.textSecondary }]}>Nueva carpeta</Text>
              </Pressable>
            </View>
          ) : (
            <View style={cell}>
              <FolderTile binder={item.binder} preview={previews?.get(item.binder.id) ?? null} money={money} />
            </View>
          )
        }
        ListEmptyComponent={
          binders.bindersReady ? undefined : (
            <View style={styles.empty}>
              <ActivityIndicator color={colors.accentText} />
            </View>
          )
        }
      />
      <FolderForm
        visible={creating}
        mode="create"
        onClose={() => setCreating(false)}
        onDone={(binder) => {
          setCreating(false)
          router.push({ pathname: '/carpetas/[id]', params: { id: binder.id } })
        }}
      />
    </SafeAreaView>
  )
}

function FolderCover({ thumbs }: { thumbs: FolderPreview['thumbs'] }) {
  const { colors } = useTheme()
  const shown = thumbs.filter((thumb) => thumb.imageUrl).slice(0, 4)
  if (shown.length === 0) {
    return (
      <View style={[styles.preview, { backgroundColor: colors.bgSubtle }]}>
        <Ionicons name="albums-outline" size={30} color={colors.textSecondary} />
      </View>
    )
  }
  if (shown.length === 1) {
    return (
      <View style={[styles.preview, { backgroundColor: colors.bgSubtle }]}>
        <Image source={{ uri: shown[0]!.imageUrl! }} resizeMode="cover" style={styles.thumbFull} accessibilityLabel={shown[0]!.name} />
      </View>
    )
  }
  if (shown.length === 2) {
    return (
      <View style={[styles.preview, styles.previewRow, { backgroundColor: colors.bgSubtle }]}>
        {shown.map((thumb) => (
          <Image key={thumb.cardId} source={{ uri: thumb.imageUrl! }} resizeMode="cover" style={styles.thumbHalf} accessibilityLabel={thumb.name} />
        ))}
      </View>
    )
  }
  if (shown.length === 3) {
    return (
      <View style={[styles.preview, { backgroundColor: colors.bgSubtle }]}>
        <View style={styles.previewTop}>
          {shown.slice(0, 2).map((thumb) => (
            <Image key={thumb.cardId} source={{ uri: thumb.imageUrl! }} resizeMode="cover" style={styles.thumbHalf} accessibilityLabel={thumb.name} />
          ))}
        </View>
        <Image source={{ uri: shown[2]!.imageUrl! }} resizeMode="cover" style={styles.thumbWide} accessibilityLabel={shown[2]!.name} />
      </View>
    )
  }
  return (
    <View style={[styles.preview, styles.previewGrid, { backgroundColor: colors.bgSubtle }]}>
      {shown.map((thumb) => (
        <Image key={thumb.cardId} source={{ uri: thumb.imageUrl! }} resizeMode="cover" style={styles.thumb} accessibilityLabel={thumb.name} />
      ))}
    </View>
  )
}

function FolderTile({ binder, preview, money }: { binder: BinderRow; preview: FolderPreview | null; money: (mxn: number | null | undefined) => string }) {
  const { colors } = useTheme()
  const unique = preview ? new Set(preview.cards.map((card) => card.card_id)).size : 0
  const thumbs = preview?.thumbs ?? []
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={binder.name}
      onPress={() => router.push({ pathname: '/carpetas/[id]', params: { id: binder.id } })}
      style={({ pressed }) => [styles.folder, { backgroundColor: colors.bgSurface, borderColor: pressed ? colors.accentText : colors.borderSubtle }]}
    >
      <FolderCover thumbs={thumbs} />
      <Text style={[type.label, { color: colors.textPrimary }]} numberOfLines={2}>
        {binder.name}
      </Text>
      <Text style={[type.caption, { color: colors.textSecondary }]}>{PRICE_LEVEL_LABEL.mercado}</Text>
      <Text style={[type.title, numeric, { color: colors.textPrimary }]} numberOfLines={1}>
        {preview ? (preview.ready || preview.value > 0 ? money(preview.value) : '…') : '…'}
      </Text>
      <Text style={[type.caption, numeric, { color: colors.textSecondary }]} numberOfLines={1}>
        {preview ? progressLabel(preview.quantity, unique) : ' '}
      </Text>
      <View style={[styles.badge, { borderColor: colors.borderSubtle, backgroundColor: colors.bgSubtle }]}>
        <Ionicons name={binder.is_public ? 'globe-outline' : 'lock-closed-outline'} size={12} color={colors.textSecondary} />
        <Text style={[type.caption, { color: colors.textSecondary }]}>{binder.is_public ? 'Pública' : 'Privada'}</Text>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { gap: space.lg, paddingHorizontal: space.lg, paddingTop: space.md },
  list: { gap: space.md, paddingBottom: space.xxl, paddingHorizontal: space.lg },
  header: { gap: space.sm, paddingBottom: space.sm, paddingTop: space.md },
  column: { gap: space.md },
  folder: { borderRadius: radius.card, borderWidth: 1, gap: 4, padding: space.sm },
  preview: { alignItems: 'center', aspectRatio: 1.25, borderRadius: 8, justifyContent: 'center', marginBottom: space.xs, overflow: 'hidden' },
  previewRow: { flexDirection: 'row', height: '100%', width: '100%' },
  previewTop: { flexDirection: 'row', height: '50%', width: '100%' },
  previewGrid: { flexDirection: 'row', flexWrap: 'wrap', height: '100%', width: '100%' },
  thumb: { height: '50%', width: '50%' },
  thumbFull: { height: '100%', width: '100%' },
  thumbHalf: { height: '100%', width: '50%' },
  thumbWide: { height: '50%', width: '100%' },
  badge: { alignItems: 'center', alignSelf: 'flex-start', borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: 4, marginTop: 4, paddingHorizontal: space.sm, paddingVertical: 2 },
  ghost: { alignItems: 'center', aspectRatio: 0.72, borderRadius: radius.card, borderStyle: 'dashed', borderWidth: 1.5, gap: space.sm, justifyContent: 'center' },
  empty: { alignItems: 'center', paddingVertical: space.xxl },
})
