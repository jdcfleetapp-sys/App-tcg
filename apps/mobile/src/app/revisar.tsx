import Ionicons from '@expo/vector-icons/Ionicons'
import { translateCardName } from '@kardexia/shared/text/cardEffectText'
import { printedNumber } from '@kardexia/shared/scanner/matchPipeline'
import { batchNotice, batchTotal, leaveWarning, readyToAdd, todayPrice, type ScanItem } from '@kardexia/shared/scanner/scanBatch'
import { selectedHit } from '@kardexia/shared/scanner/scanClient'
import { plural } from '@kardexia/shared/text/plural'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, BackHandler, FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Button, ConfirmDialog, Notice } from '../components/ui'
import { usePortfolioMoney } from '../prefs/preferences'
import { reviewView, savedMessage, type SavedBatch } from '../scanner/postSave'
import { CardPicture, Chip, ProgressPill, ReviewBadge } from '../scanner/parts'
import { pendingPill } from '../scanner/pendingScans'
import { SaveSheet } from '../scanner/SaveSheet'
import { ScanDetail } from '../scanner/ScanDetail'
import { discardBatch, removeItem, restoreItem, useScanSession, type Removed } from '../scanner/scanSession'
import { numeric, radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'

const UNDO_MS = 5000

export default function ReviewScreen() {
  const router = useRouter()
  const { colors } = useTheme()
  const scan = useScanSession()
  const [openId, setOpenId] = useState<string | null>(null)
  const [saveOpen, setSaveOpen] = useState(false)
  const [leaving, setLeaving] = useState<string | null>(null)
  const money = usePortfolioMoney()
  const [removed, setRemoved] = useState<Removed | null>(null)
  const undoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const open = scan.items.find((item) => item.id === openId) ?? null
  const copies = scan.items.filter(readyToAdd).reduce((sum, item) => sum + item.quantity, 0)
  const total = batchTotal(scan.items)
  const totalText = total > 0 ? money(total) : ''
  const pill = pendingPill(scan.jobs, scan.items)
  const notice = batchNotice(scan.items)
  const view = reviewView({ items: scan.items, pending: scan.jobs.pending, lastSaved: scan.lastSaved })

  const exit = useCallback(() => {
    setLeaving(null)
    discardBatch()
    router.back()
  }, [router])

  const leave = useCallback(() => {
    const warning = leaveWarning(scan.items, scan.jobs.pending)
    if (warning) setLeaving(warning)
    else exit()
  }, [exit, scan.items, scan.jobs.pending])

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        leave()
        return true
      })
      return () => subscription.remove()
    }, [leave]),
  )

  useEffect(() => () => clearTimeout(undoTimer.current), [])

  function remove(id: string) {
    const entry = removeItem(id)
    if (!entry) return
    setRemoved(entry)
    clearTimeout(undoTimer.current)
    undoTimer.current = setTimeout(() => setRemoved(null), UNDO_MS)
  }

  function undo() {
    if (removed) restoreItem(removed)
    clearTimeout(undoTimer.current)
    setRemoved(null)
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Salir del lote" onPress={leave} hitSlop={10} style={styles.back}>
          <Text style={[type.title, { color: colors.textPrimary }]}>←</Text>
        </Pressable>
        <Text accessibilityRole="header" style={[type.title, styles.caps, styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
          Revisar lote
        </Text>
        <Text style={[type.label, numeric, styles.total, { color: colors.accentText }]} numberOfLines={1}>
          {totalText}
        </Text>
      </View>
      {copies > 0 ? (
        <Text style={[type.caption, styles.subtitle, { color: colors.textSecondary }]}>
          {`${plural(copies, 'carta')} ${copies === 1 ? 'lista' : 'listas'} · Toca una carta para editar`}
        </Text>
      ) : null}

      {notice ? <Text style={[type.label, styles.notice, { color: colors.textSecondary }]}>{notice}</Text> : null}
      {scan.lastSaved && view === 'list' ? (
        <View style={styles.notice}>
          <Notice tone="ok">{savedMessage(scan.lastSaved)}</Notice>
        </View>
      ) : null}
      {scan.notice ? (
        <View style={styles.notice}>
          <Notice tone="info">{scan.notice}</Notice>
        </View>
      ) : null}

      <FlatList
        data={scan.items}
        extraData={scan.items.map((item) => `${item.id}:${item.status}:${item.selectedId}`).join('|')}
        keyExtractor={(item) => item.id}
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => <Row item={item} price={todayPrice(item, scan.fx) ?? item.priceMxn} money={money} onOpen={() => setOpenId(item.id)} onRemove={() => remove(item.id)} />}
        ListEmptyComponent={
          view === 'saved' && scan.lastSaved ? (
            <SavedCard
              saved={scan.lastSaved}
              onScanMore={() => router.back()}
              onOpenFolder={(id) => {
                discardBatch()
                router.replace('/carpetas')
                requestAnimationFrame(() => {
                  router.push({ pathname: '/carpetas/[id]', params: { id } })
                })
              }}
            />
          ) : view === 'empty' ? (
            <View style={styles.empty}>
              <Text style={[type.body, { color: colors.textSecondary, textAlign: 'center' }]}>No hay cartas en el lote.</Text>
            </View>
          ) : undefined
        }
      />

      <View style={[styles.footer, { borderTopColor: colors.borderSubtle }]}>
        {removed ? (
          <View style={[styles.snack, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
            <Text style={[type.label, { color: colors.textPrimary, flex: 1 }]}>Quité la carta del lote.</Text>
            <Pressable accessibilityRole="button" onPress={undo} hitSlop={14}>
              <Text style={[type.label, { color: colors.accentText }]}>Deshacer</Text>
            </Pressable>
          </View>
        ) : null}
        <ProgressPill progress={pill.progress} batch="" />
        {view === 'saved' ? null : (
        <View style={styles.actions}>
          <View style={styles.action}>
            <Button label="Escanear más" variant="ghost" singleLine onPress={() => router.back()} />
          </View>
          <View style={styles.action}>
            <Button
              label={copies > 0 ? `Guardar ${copies}${totalText ? ` · ${totalText}` : ''}` : 'Guardar'}
              singleLine
              onPress={() => setSaveOpen(true)}
              disabled={copies === 0 || scan.saving}
            />
          </View>
        </View>
        )}
      </View>

      <ScanDetail item={open} fx={scan.fx} onClose={() => setOpenId(null)} />
      {leaving ? (
        <ConfirmDialog
          danger
          title="¿Salir del lote?"
          message={leaving}
          confirmLabel="Salir y descartar"
          cancelLabel="Seguir revisando"
          onConfirm={exit}
          onCancel={() => setLeaving(null)}
        />
      ) : null}
      {saveOpen ? (
        <SaveSheet
          copies={copies}
          onClose={() => setSaveOpen(false)}
          onSaved={() => {
            setSaveOpen(false)
            setRemoved(null)
          }}
        />
      ) : null}
    </SafeAreaView>
  )
}

/** Confirmación al vaciar el lote: lo guardado, y seguir escaneando o abrir la carpeta. */
function SavedCard({ saved, onScanMore, onOpenFolder }: { saved: SavedBatch; onScanMore: () => void; onOpenFolder: (id: string) => void }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.savedCard, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
      <View style={[styles.savedIcon, { backgroundColor: colors.accentBg }]}>
        <Ionicons name="checkmark" size={26} color={colors.accentFg} />
      </View>
      <Text accessibilityLiveRegion="polite" style={[type.title, { color: colors.textPrimary, textAlign: 'center' }]}>
        {savedMessage(saved)}
      </Text>
      <View style={[styles.actions, styles.stretch]}>
        <View style={styles.action}>
          <Button label="Escanear más" variant="ghost" onPress={onScanMore} />
        </View>
        <View style={styles.action}>
          <Button label="Ver carpeta" onPress={() => onOpenFolder(saved.binderId)} />
        </View>
      </View>
    </View>
  )
}

function Row({ item, price, money, onOpen, onRemove }: { item: ScanItem; price: number | null; money: (mxn: number) => string; onOpen: () => void; onRemove: () => void }) {
  const { colors } = useTheme()
  const hit = selectedHit(item)
  const name = translateCardName(hit?.name || item.read?.name || 'Carta', item.language === 'EN' ? 'EN' : 'ES-LATAM')
  const number = printedNumber(item.read, hit)
  const reading = item.status === 'reading'
  const failed = item.status === 'error'
  const review = !reading && (item.confidence === 'review' || !readyToAdd(item))
  const variant = item.variants.find((option) => option.id === item.variant)
  return (
    <View style={[styles.row, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={reading ? 'Analizando foto' : `${name}${number ? `, ${number}` : ''}. Abrir detalle`}
        disabled={reading}
        onPress={onOpen}
        style={styles.rowMain}
      >
        {reading || !hit ? (
          <View>
            {item.previewUrl ? <Image source={{ uri: item.previewUrl }} resizeMode="cover" style={[styles.thumb, { backgroundColor: colors.bgSubtle }]} /> : <View style={[styles.thumb, { backgroundColor: colors.bgSubtle }]} />}
            {reading ? <ActivityIndicator style={StyleSheet.absoluteFill} color="#FFFFFF" /> : null}
          </View>
        ) : (
          <CardPicture hit={hit} language={item.language} photoUri={item.previewUrl} label={name} style={styles.thumb} />
        )}
        <View style={styles.rowText}>
          {reading ? (
            <Text style={[type.label, { color: colors.textSecondary }]}>Analizando…</Text>
          ) : (
            <>
              <Text style={[type.label, { color: colors.textPrimary }]} numberOfLines={2}>
                {number ? `${name} · ${number}` : name}
              </Text>
              {hit?.setName ? (
                <Text style={[type.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                  {hit.setName}
                </Text>
              ) : null}
              {failed || (!hit && item.message) ? (
                <Text style={[type.caption, { color: colors.statusDown }]} numberOfLines={3}>
                  {item.message || 'Sin coincidencia'}
                </Text>
              ) : null}
              {hit ? (
                <View style={styles.chips}>
                  <Chip label={item.language} />
                  {variant ? <Chip label={variant.label} /> : null}
                  <Chip label={item.condition} />
                  {item.quantity > 1 ? <Chip label={`×${item.quantity}`} /> : null}
                </View>
              ) : null}
              <View style={styles.priceLine}>
                {hit ? <Text style={[type.label, numeric, { color: colors.accentText }]}>{price == null ? 'Sin precio' : `Mercado ${money(price)}`}</Text> : null}
                {review ? <ReviewBadge /> : null}
              </View>
            </>
          )}
        </View>
        {reading ? null : <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} style={styles.chevron} />}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Quitar del lote"
        onPress={onRemove}
        hitSlop={6}
        style={[styles.remove, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}
      >
        <Ionicons name="close" size={16} color={colors.textSecondary} />
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingVertical: space.sm },
  back: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  caps: { letterSpacing: 0.6, textTransform: 'uppercase' },
  title: { flex: 1, textAlign: 'center' },
  total: { minWidth: 44, textAlign: 'right' },
  subtitle: { paddingBottom: space.sm, paddingHorizontal: space.lg, textAlign: 'center' },
  chevron: { alignSelf: 'center', opacity: 0.6 },
  notice: { paddingBottom: space.sm, paddingHorizontal: space.lg },
  list: { flexGrow: 1, gap: space.sm, padding: space.lg },
  empty: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingVertical: space.xxl },
  savedCard: { alignItems: 'center', alignSelf: 'stretch', borderRadius: radius.container, borderWidth: 1, gap: space.lg, marginTop: space.xl, padding: space.xl },
  savedIcon: { alignItems: 'center', borderRadius: radius.pill, height: 52, justifyContent: 'center', width: 52 },
  row: { alignItems: 'center', borderRadius: radius.container, borderWidth: 1, flexDirection: 'row', gap: space.sm, padding: space.md },
  rowMain: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: space.md },
  thumb: { borderRadius: 6, height: 84, width: 60 },
  rowText: { flex: 1, gap: 4, minWidth: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  priceLine: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  remove: { alignItems: 'center', alignSelf: 'center', borderRadius: radius.pill, borderWidth: 1, height: 36, justifyContent: 'center', marginLeft: space.sm, width: 36 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md },
  snack: { alignItems: 'center', borderRadius: radius.card, borderWidth: 1, flexDirection: 'row', gap: space.md, padding: space.md },
  actions: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1 },
  stretch: { alignSelf: 'stretch' },
})
