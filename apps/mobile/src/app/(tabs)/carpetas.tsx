import Ionicons from '@expo/vector-icons/Ionicons'
import { progressLabel } from '@kardexia/shared/collection/binderPricing'
import { FREE_BINDER_LIMIT, type BinderRow } from '@kardexia/shared/collection/binders'
import { useProPaywall } from '../../account/proPaywall'
import { clearFolderPreviews, folderPreviewKey, readFolderPreviews, subscribeFolderPreviews, writeFolderPreviews, type FolderPreview } from '@kardexia/shared/collection/folderPreviewCache'
import { loadFolderPreviews, mergeFolderPreviews } from '@kardexia/shared/collection/folderPreviews'
import { PRICE_LEVEL_LABEL } from '@kardexia/shared/pricing/priceLevels'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Image } from 'expo-image'
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { usePlan } from '../../account/usePlan'
import { useAuth } from '../../auth/AuthProvider'
import { cardsSnapshot, refreshBinders, useBinders } from '../../collection/binderStore'
import { persistFolderMemory } from '../../collection/userSnapshot'
import { FolderForm } from '../../components/FolderForm'
import { useGridCell } from '../../components/kit'
import { ProfileAvatar } from '../../components/ProfileAvatar'
import { SignInPrompt } from '../../components/SignInPrompt'
import { Notice } from '../../components/ui'
import { usePortfolioMoney } from '../../prefs/preferences'
import { numeric, radius, space, type } from '../../theme/tokens'
import { useTheme } from '../../theme/useTheme'

type Tile = { kind: 'folder'; binder: BinderRow } | { kind: 'new' }

export default function BindersScreen() {
  const { colors } = useTheme()
  const { session } = useAuth()
  const binders = useBinders()
  const plan = usePlan()
  const paywall = useProPaywall()
  const money = usePortfolioMoney()
  const cell = useGridCell()
  const ids = binders.binders.map((binder) => binder.id)
  const key = folderPreviewKey(ids)
  const [previews, setPreviews] = useState<Map<string, FolderPreview> | null>(() => (key ? readFolderPreviews(key) : null))
  const [creating, setCreating] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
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
      if (cached) setPreviews(cached)
      const stop = subscribeFolderPreviews(() => {
        const next = readFolderPreviews(key)
        if (next) setPreviews(next)
      })
      let active = true
      loadFolderPreviews(listRef.current, (partial) => {
        if (!active) return
        setPreviews((current) => mergeFolderPreviews(current ?? cached, partial))
      })
        .then((done) => {
          writeFolderPreviews(key, done)
          if (session) persistFolderMemory(session.user.id, listRef.current, cardsSnapshot(), binders.activeId)
          if (active) setPreviews(done)
        })
        .catch(() => undefined)
      return () => {
        active = false
        stop()
      }
    }, [binders.activeId, binders.bindersReady, key, session]),
  )

  if (!session) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, styles.pad, { backgroundColor: colors.bgBase }]}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={[type.display, { color: colors.textPrimary, flex: 1 }]}>
            Carpetas
          </Text>
          <ProfileAvatar />
        </View>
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
              clearFolderPreviews()
              void refreshBinders().finally(() => setRefreshing(false))
            }}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Text accessibilityRole="header" style={[type.display, { color: colors.textPrimary, flex: 1 }]}>
                Carpetas
              </Text>
              <ProfileAvatar />
            </View>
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
              <FolderTile binder={item.binder} preview={previews?.get(item.binder.id) ?? null} money={money} cover={Math.max(96, cell.width - space.sm * 2)} />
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

function CoverImage({ uri, label, width, height }: { uri: string; label: string; width: number; height: number }) {
  return (
    <View style={{ height, overflow: 'hidden', width }}>
      <Image source={{ uri }} contentFit="cover" cachePolicy="memory-disk" transition={120} accessibilityLabel={label} style={{ height, width }} />
    </View>
  )
}

function FolderCover({ thumbs, size }: { thumbs: FolderPreview['thumbs']; size: number }) {
  const { colors } = useTheme()
  const shown = thumbs.filter((thumb) => thumb.imageUrl).slice(0, 4)
  const height = Math.round(size / 1.25)
  const halfW = Math.floor(size / 2)
  const halfH = Math.floor(height / 2)
  const frame = [styles.preview, { backgroundColor: colors.bgSubtle, height, width: size }]
  if (shown.length === 0) {
    return (
      <View style={frame}>
        <Ionicons name="albums-outline" size={30} color={colors.textSecondary} />
      </View>
    )
  }
  if (shown.length === 1) {
    return (
      <View style={frame}>
        <CoverImage uri={shown[0]!.imageUrl!} label={shown[0]!.name} width={size} height={height} />
      </View>
    )
  }
  if (shown.length === 2) {
    return (
      <View style={[frame, styles.previewRow]}>
        {shown.map((thumb) => (
          <CoverImage key={thumb.cardId} uri={thumb.imageUrl!} label={thumb.name} width={halfW} height={height} />
        ))}
      </View>
    )
  }
  if (shown.length === 3) {
    return (
      <View style={frame}>
        <View style={[styles.previewTop, { height: halfH, width: size }]}>
          {shown.slice(0, 2).map((thumb) => (
            <CoverImage key={thumb.cardId} uri={thumb.imageUrl!} label={thumb.name} width={halfW} height={halfH} />
          ))}
        </View>
        <CoverImage uri={shown[2]!.imageUrl!} label={shown[2]!.name} width={size} height={halfH} />
      </View>
    )
  }
  return (
    <View style={[frame, styles.previewGrid]}>
      {shown.map((thumb) => (
        <CoverImage key={thumb.cardId} uri={thumb.imageUrl!} label={thumb.name} width={halfW} height={halfH} />
      ))}
    </View>
  )
}

function FolderTile({
  binder,
  preview,
  money,
  cover,
}: {
  binder: BinderRow
  preview: FolderPreview | null
  money: (mxn: number | null | undefined) => string
  cover: number
}) {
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
      <FolderCover thumbs={thumbs} size={cover} />
      <Text style={[type.label, { color: colors.textPrimary }]} numberOfLines={2}>
        {binder.name}
      </Text>
      <Text style={[type.caption, { color: colors.textSecondary }]}>{PRICE_LEVEL_LABEL.mercado}</Text>
      <Text style={[type.title, numeric, { color: colors.textPrimary }]} numberOfLines={1}>
        {preview ? money(preview.value) : '…'}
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
  titleRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  column: { gap: space.md },
  folder: { borderRadius: radius.card, borderWidth: 1, gap: 4, overflow: 'hidden', padding: space.sm },
  preview: { alignItems: 'center', borderRadius: 8, justifyContent: 'center', marginBottom: space.xs, overflow: 'hidden' },
  previewRow: { flexDirection: 'row' },
  previewTop: { flexDirection: 'row' },
  previewGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  badge: { alignItems: 'center', alignSelf: 'flex-start', borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: 4, marginTop: 4, paddingHorizontal: space.sm, paddingVertical: 2 },
  ghost: { alignItems: 'center', aspectRatio: 0.72, borderRadius: radius.card, borderStyle: 'dashed', borderWidth: 1.5, gap: space.sm, justifyContent: 'center' },
  empty: { alignItems: 'center', paddingVertical: space.xxl },
})
