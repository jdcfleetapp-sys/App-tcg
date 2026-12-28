import Ionicons from '@expo/vector-icons/Ionicons'
import { binderSharePath, visibilityNote } from '@kardexia/shared/collection/binderShare'
import {
  gradedNotice,
  paidCardsNote,
  paidPerformance,
  portfolioChartBase,
  portfolioChartNote,
  progressLabel,
  sortBinderLines,
  topBinderLines,
  unpricedNote,
  type LineSort,
  type PricedBinderLine,
} from '@kardexia/shared/collection/binderPricing'
import { featuredNumber } from '@kardexia/shared/catalog/featured'
import { gradeBadge } from '@kardexia/shared/catalog/grading'
import { getBilingualSets, matchesSearchQuery } from '@kardexia/shared/catalog/tcgdex'
import { variantLabel } from '@kardexia/shared/pricing/cardVariants'
import { previewFromLines } from '@kardexia/shared/collection/folderPreviews'
import { folderPreviewKey, upsertFolderPreview } from '@kardexia/shared/collection/folderPreviewCache'
import { formatPercent, withSign } from '@kardexia/shared/pricing/currency'
import { portfolioHistoryView, priceChange, type HistoryRange } from '@kardexia/shared/pricing/priceChange'
import { PRICE_LEVEL_LABEL } from '@kardexia/shared/pricing/priceLevels'
import { plural } from '@kardexia/shared/text/plural'
import * as Clipboard from 'expo-clipboard'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useMemo, useState, type ComponentProps } from 'react'
import { ActivityIndicator, FlatList, Modal, Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAuth } from '../../auth/AuthProvider'
import { cardsSnapshot, changeQuantity, deleteFolder, moveCard, openBinder, removeCard, reloadBinder, setFolderVisibility, useBinders } from '../../collection/binderStore'
import { persistFolderMemory, serializeQuotes, writeUserSnapshot } from '../../collection/userSnapshot'
import { peekQuoteBag, useBinderHistory, useBinderQuotes } from '../../collection/useBinderQuotes'
import { CardEditor } from '../../components/CardEditor'
import { FolderForm } from '../../components/FolderForm'
import { CardArt, HelpButton, QuantityPill, Sheet, useGridCell } from '../../components/kit'
import { PriceChart } from '../../components/PriceChart'
import { ConfirmDialog, EmptyState, LoadError, Notice } from '../../components/ui'
import { WEB_ORIGIN } from '../../lib/platform'
import { usePortfolioMoney, usePreferences } from '../../prefs/preferences'
import { friendlyError } from '../../scanner/scanErrors'
import { Segmented } from '../../scanner/parts'
import { fonts, numeric, radius, space, type } from '../../theme/tokens'
import { useTheme } from '../../theme/useTheme'

type Tab = 'resumen' | 'cartas'
const SORTS: { id: LineSort; label: string }[] = [
  { id: 'precio', label: 'Precio' },
  { id: 'nombre', label: 'Nombre' },
  { id: 'numero', label: 'Número' },
]
const NO_TOTALS = new Map<string, number | null>()
type MenuItem = { label: string; icon: ComponentProps<typeof Ionicons>['name']; danger?: boolean; onPress: () => void }

export default function FolderScreen() {
  const insets = useSafeAreaInsets()
  const params = useLocalSearchParams<{ id: string }>()
  const binderId = String(params.id ?? '')
  const { session } = useAuth()
  const { colors } = useTheme()
  const { currency } = usePreferences()
  const money = usePortfolioMoney()
  const state = useBinders()
  const binder = state.binders.find((item) => item.id === binderId) ?? null
  const isOpen = state.activeId === binderId
  const cards = useMemo(() => (isOpen ? state.cards : []), [isOpen, state.cards])
  const quotes = useBinderQuotes(cards)
  const history = useBinderHistory(quotes.lines)
  const [range, setRange] = useState<HistoryRange>('3M')
  const [tab, setTab] = useState<Tab>('resumen')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<LineSort>('precio')
  const [totals, setTotals] = useState(NO_TOTALS)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null)
  const [infoOpen, setInfoOpen] = useState(false)
  const [menu, setMenu] = useState<{ title: string; items: MenuItem[] } | null>(null)
  const [editing, setEditing] = useState<PricedBinderLine | null>(null)
  const [moving, setMoving] = useState<PricedBinderLine | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [visibilityBusy, setVisibilityBusy] = useState(false)
  const [confirming, setConfirming] = useState<{ kind: 'folder' } | { kind: 'card'; line: PricedBinderLine } | null>(null)
  const [confirmBusy, setConfirmBusy] = useState(false)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const cell = useGridCell()

  useEffect(() => {
    if (binderId) void openBinder(binderId)
  }, [binderId])

  // Total oficial de cada expansión, para el número como viene impreso (`084/103`).
  useEffect(() => {
    let active = true
    getBilingualSets()
      .then((sets) => {
        if (active) setTotals(new Map(sets.map((set) => [set.id, set.officialCount ?? set.cardCount])))
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const view = useMemo(() => portfolioHistoryView(history.series ?? [], range), [history.series, range])
  const variation = history.status === 'ready' ? priceChange(view.points) : null
  const unique = useMemo(() => new Set(quotes.lines.map((line) => line.cardId)).size, [quotes.lines])
  const performance = useMemo(() => paidPerformance(quotes.lines), [quotes.lines])
  const lines = useMemo(
    () => quotes.lines.map((line) => ({ ...line, numberLabel: featuredNumber({ id: line.cardId, localId: line.numberLabel, numberLabel: line.numberLabel }, totals) })),
    [quotes.lines, totals],
  )
  const top = useMemo(() => topBinderLines(lines), [lines])
  const shown = useMemo(() => {
    const filtered = lines.filter((line) => !query.trim() || matchesSearchQuery(query, [line.name, line.numberLabel, line.setName]))
    return sortBinderLines(filtered, sort)
  }, [lines, query, sort])
  const loadError = isOpen ? state.error : null
  // Sin cartas y con error no se sabe si la carpeta está vacía.
  const failed = loadError != null && cards.length === 0
  const ready = isOpen && state.cardsReady && !failed
  // Sin precios todavía, los totales serían MX$ 0: se muestra el esqueleto hasta tenerlos.
  const valuesReady = ready && !quotes.loading
  const records = quotes.lines.length

  useEffect(() => {
    if (!binderId || !valuesReady || quotes.error || !state.bindersReady) return
    const preview = previewFromLines(cards, quotes.lines, true)
    upsertFolderPreview(folderPreviewKey(state.binders.map((item) => item.id)), binderId, preview)
    const userId = session?.user.id
    if (!userId) return
    persistFolderMemory(userId, state.binders, cardsSnapshot(), state.activeId)
    const bag = peekQuoteBag()
    if (bag) void writeUserSnapshot(userId, { quotes: serializeQuotes(bag) })
  }, [binderId, cards, quotes.error, quotes.lines, session?.user.id, state.activeId, state.binders, state.bindersReady, valuesReady])
  const listExtra = useMemo(() => ({ money, loading: quotes.loading }), [money, quotes.loading])
  const shareUrl = binder ? `${WEB_ORIGIN}${binderSharePath(binder.share_slug)}` : ''

  async function run(task: () => Promise<unknown>, fallback: string) {
    setNotice(null)
    try {
      await task()
    } catch (reason) {
      setNotice({ tone: 'error', text: friendlyError(reason, fallback) })
    }
  }

  function chooseVisibility(next: 'private' | 'public') {
    if (!binder || visibilityBusy || binder.is_public === (next === 'public')) return
    setVisibilityBusy(true)
    void run(() => setFolderVisibility(binder.id, next === 'public'), 'No pude cambiar la visibilidad.').finally(() => setVisibilityBusy(false))
  }

  function confirmDelete() {
    if (!binder) return
    setConfirmError(null)
    setConfirming({ kind: 'folder' })
  }

  function confirmRemove(line: PricedBinderLine) {
    setConfirmError(null)
    setConfirming({ kind: 'card', line })
  }

  async function confirmAction() {
    if (!confirming || confirmBusy) return
    setConfirmBusy(true)
    setConfirmError(null)
    try {
      if (confirming.kind === 'card') await removeCard(confirming.line.id)
      else await deleteFolder(binderId)
      setConfirming(null)
      if (confirming.kind === 'folder') router.back()
    } catch (reason) {
      setConfirmError(friendlyError(reason, confirming.kind === 'card' ? 'No pude quitar la carta.' : 'No pude eliminar la carpeta.'))
    } finally {
      setConfirmBusy(false)
    }
  }

  function cardMenu(line: PricedBinderLine) {
    setMenu({
      title: line.name,
      items: [
        { label: 'Editar', icon: 'create-outline', onPress: () => setEditing(line) },
        ...(state.binders.length > 1 ? [{ label: 'Mover a otra carpeta', icon: 'swap-horizontal' as const, onPress: () => setMoving(line) }] : []),
        { label: 'Quitar', icon: 'trash-outline', danger: true, onPress: () => confirmRemove(line) },
      ],
    })
  }

  const header = (
    <View style={styles.header}>
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Volver" hitSlop={4} onPress={() => (router.canGoBack() ? router.back() : router.replace('/carpetas'))} style={styles.back}>
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text accessibilityRole="header" style={[type.title, styles.name, { color: colors.textPrimary }]} numberOfLines={1}>
          {binder?.name ?? 'Carpeta'}
        </Text>
        {binder ? <VisibilitySwitch value={binder.is_public ? 'public' : 'private'} busy={visibilityBusy} onChange={chooseVisibility} /> : null}
        <HelpButton icon="info" label="Qué ve quien tiene el enlace" onPress={() => setInfoOpen(true)} />
        {binder?.is_public ? (
          <>
            <IconAction
              icon="link"
              label="Copiar enlace"
              onPress={() =>
                void Clipboard.setStringAsync(shareUrl).then(() => setNotice({ tone: 'ok', text: 'Enlace copiado.' }))
              }
            />
            <IconAction icon="share-outline" label="Compartir" onPress={() => void Share.share({ message: shareUrl, url: shareUrl }).catch(() => undefined)} />
          </>
        ) : null}
        <IconAction
          icon="ellipsis-horizontal"
          label="Opciones de la carpeta"
          onPress={() =>
            setMenu({
              title: binder?.name ?? 'Carpeta',
              items: [
                { label: 'Editar', icon: 'create-outline', onPress: () => setRenaming(true) },
                { label: 'Eliminar', icon: 'trash-outline', danger: true, onPress: confirmDelete },
              ],
            })
          }
        />
      </View>
      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
      {loadError ? <LoadError message={loadError} onRetry={() => void reloadBinder(binderId)} /> : null}
      {!loadError && quotes.error ? <LoadError message={quotes.error} onRetry={quotes.retry} /> : null}

      <View style={styles.heroTotal}>
        <Text style={[type.display, numeric, { color: colors.textPrimary }]}>{valuesReady ? money(quotes.totals.intercambio) : '…'}</Text>
        <View style={styles.heroMeta}>
          {valuesReady && variation ? (
            <View style={[styles.deltaChip, { borderColor: colors.borderSubtle, backgroundColor: colors.bgSubtle }]}>
              <Text style={[type.caption, numeric, { color: variation.deltaMxn > 0 ? colors.statusUp : variation.deltaMxn < 0 ? colors.statusDown : colors.textSecondary }]}>
                {`${formatPercent(variation.deltaPct)} · ${range}`}
              </Text>
            </View>
          ) : null}
          <Text style={[type.caption, numeric, { color: colors.textSecondary }]}>{ready ? progressLabel(quotes.totals.quantity, unique) : ' '}</Text>
        </View>
      </View>
      <Segmented
        compact
        options={[
          { value: 'resumen', label: 'Resumen' },
          { value: 'cartas', label: 'Cartas' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {quotes.refreshing ? (
        <Text style={[type.caption, { color: colors.textSecondary }]}>Actualizando precios…</Text>
      ) : valuesReady && quotes.totals.unpriced > 0 ? (
        <Text style={[type.caption, { color: colors.textSecondary }]}>{unpricedNote(quotes.totals.unpriced)}</Text>
      ) : null}
      {tab === 'resumen' ? (
        <View style={styles.summary}>
          <View style={styles.kpis}>
            <Kpi label={PRICE_LEVEL_LABEL.trato} value={valuesReady ? money(quotes.totals.efectivo) : '…'} />
            <Kpi label="Progreso" value={ready ? plural(unique, 'carta') : '…'} detail={ready ? progressLabel(quotes.totals.quantity, unique).split(' · ')[0]! : null} />
            <Kpi
              label="Ganancia vs Costo"
              value={!valuesReady ? '…' : performance.gainMxn == null ? '—' : withSign(performance.gainMxn, money)}
              detail={
                !valuesReady
                  ? null
                  : performance.gainPct == null
                    ? 'Registra lo que pagaste'
                    : [formatPercent(performance.gainPct), paidCardsNote(quotes.lines)].filter(Boolean).join(' · ')
              }
              tone={performance.gainMxn ?? undefined}
            />
          </View>
          <PriceChart
            title="Evolución del portafolio"
            points={view.points}
            status={valuesReady ? history.status : 'loading'}
            range={range}
            onRange={setRange}
            currency={currency}
            fx={quotes.fx}
            money={money}
            emptyNote="Aún no hay historial suficiente"
            subtitle={view.points.length >= 2 ? portfolioChartBase(view.compared, records) : undefined}
            note={view.points.length >= 2 ? portfolioChartNote(view.compared, records, unique) : undefined}
          />
          <View style={[styles.topCard, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
            <Text style={[type.label, styles.caps, { color: colors.textPrimary }]}>Más valiosas</Text>
            {!valuesReady ? (
              <TopSkeleton />
            ) : top.length === 0 ? (
              <Text style={[type.body, { color: colors.textSecondary }]}>Todavía no hay cartas con precio.</Text>
            ) : (
              top.map((line, index) => (
                <Pressable
                  key={line.id}
                  accessibilityRole="button"
                  onPress={() =>
                    router.push({
                      pathname: '/carta/[id]',
                      params: {
                        id: line.cardId,
                        variant: line.variant,
                        name: line.name,
                        numberLabel: line.numberLabel,
                        setName: line.setName,
                        price: line.intercambio == null ? '' : String(line.intercambio),
                        imageUrl: line.imageUrl ?? '',
                        language: line.language,
                      },
                    })
                  }
                  style={[styles.topRow, index > 0 ? { borderTopColor: colors.borderSubtle, borderTopWidth: 1 } : null]}
                >
                  <Text style={[type.label, numeric, { color: colors.textSecondary, width: 18 }]}>{index + 1}</Text>
                  <CardArt card={{ imageUrl: line.imageUrl }} language={line.language} label={line.name} style={styles.topThumb} />
                  <View style={styles.topText}>
                    <Text style={[type.label, { color: colors.textPrimary }]} numberOfLines={1}>
                      {line.name}
                    </Text>
                    <Text style={[type.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                      {[line.numberLabel, line.quantity > 1 ? `×${line.quantity}` : null].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <Text style={[type.label, numeric, { color: colors.textPrimary }]}>{money((line.intercambio ?? 0) * line.quantity)}</Text>
                </Pressable>
              ))
            )}
          </View>
        </View>
      ) : (
        <View style={styles.cardsTools}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Filtrar cartas"
            placeholderTextColor={colors.textSecondary}
            autoCorrect={false}
            accessibilityLabel="Filtrar cartas"
            style={[type.body, styles.filter, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle, color: colors.textPrimary }]}
          />
          <View accessibilityRole="radiogroup" accessibilityLabel="Ordenar por" style={styles.sorts}>
            <Text style={[type.caption, { color: colors.textSecondary }]}>Ordenar</Text>
            {SORTS.map((item) => {
              const active = sort === item.id
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  hitSlop={4}
                  onPress={() => setSort(item.id)}
                  style={[styles.sort, { backgroundColor: active ? colors.accentBg : colors.bgSurface, borderColor: active ? colors.accentBg : colors.borderSubtle }]}
                >
                  <Text style={[type.caption, { color: active ? colors.accentFg : colors.textPrimary, fontFamily: active ? fonts.bold : fonts.medium }]}>{item.label}</Text>
                </Pressable>
              )
            })}
          </View>
        </View>
      )}
    </View>
  )

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <FlatList
        data={tab === 'cartas' && ready ? shown : []}
        extraData={listExtra}
        key={tab}
        numColumns={2}
        keyExtractor={(line) => line.id}
        columnWrapperStyle={styles.column}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + space.xxl }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={header}
        initialNumToRender={8}
        windowSize={7}
        renderItem={({ item }) => (
          <View style={cell}>
            <LineTile line={item} money={money} loading={quotes.loading} onMenu={() => cardMenu(item)} onQuantity={(next) => void run(() => changeQuantity(item.id, next), 'No pude cambiar la cantidad.')} />
          </View>
        )}
        ListEmptyComponent={
          tab !== 'cartas' || failed ? undefined : !ready ? (
            <View style={styles.empty}>
              <ActivityIndicator color={colors.accentText} />
            </View>
          ) : quotes.lines.length === 0 ? (
            <EmptyState icon="albums-outline" title="Esta carpeta está vacía" body="Agrega cartas desde Explorar o el escáner." action={{ label: 'Explorar cartas', onPress: () => router.navigate('/') }} />
          ) : (
            <Text style={[type.body, styles.emptyText, { color: colors.textSecondary }]}>Ninguna carta coincide.</Text>
          )
        }
      />

      <ActionMenu menu={menu} onClose={() => setMenu(null)} />
      <CardEditor line={editing} variants={editing ? (quotes.variants.get(editing.cardId) ?? []) : []} onClose={() => setEditing(null)} />
      <Sheet visible={moving != null} title="Mover a otra carpeta" onClose={() => setMoving(null)}>
        <Text style={[type.body, { color: colors.textSecondary }]}>Se conservan condición, idioma, variante, costo, notas y certificado.</Text>
        {state.binders
          .filter((item) => item.id !== binderId)
          .map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              onPress={() => {
                const line = moving
                setMoving(null)
                if (line) void run(() => moveCard(line.id, item.id).then(() => setNotice({ tone: 'ok', text: `Movida a ${item.name}.` })), 'No pude mover la carta.')
              }}
              style={({ pressed }) => [styles.moveRow, { backgroundColor: pressed ? colors.bgSubtle : colors.bgSurface, borderColor: colors.borderSubtle }]}
            >
              <Ionicons name="albums-outline" size={18} color={colors.textSecondary} />
              <Text style={[type.body, { color: colors.textPrimary, flex: 1 }]} numberOfLines={1}>
                {item.name}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
            </Pressable>
          ))}
      </Sheet>
      <Sheet visible={infoOpen} title={binder?.is_public ? 'Carpeta pública' : 'Carpeta privada'} onClose={() => setInfoOpen(false)}>
        <Text style={[type.body, { color: colors.textPrimary }]}>{visibilityNote(Boolean(binder?.is_public))}</Text>
        {binder?.is_public ? <Text style={[type.caption, { color: colors.textSecondary }]} selectable>{shareUrl}</Text> : null}
      </Sheet>
      {confirming ? (
        <ConfirmDialog
          danger
          title={confirming.kind === 'card' ? '¿Quitar la carta?' : '¿Eliminar la carpeta?'}
          message={
            confirming.kind === 'card'
              ? `Se quitará ${confirming.line.name}${confirming.line.quantity > 1 ? ` con sus ${confirming.line.quantity} copias` : ''} de esta carpeta.`
              : `Se borrará «${binder?.name ?? 'la carpeta'}» con todas sus cartas. No se puede deshacer.`
          }
          confirmLabel={confirming.kind === 'card' ? 'Quitar' : 'Eliminar'}
          busy={confirmBusy}
          error={confirmError}
          onConfirm={() => void confirmAction()}
          onCancel={() => setConfirming(null)}
        />
      ) : null}
      {binder ? <FolderForm visible={renaming} mode="edit" binder={binder} onClose={() => setRenaming(false)} onDone={() => setRenaming(false)} /> : null}
    </SafeAreaView>
  )
}

function IconAction({ icon, label, onPress }: { icon: ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }) {
  const { colors } = useTheme()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress} style={({ pressed }) => [styles.iconAction, { borderColor: colors.borderSubtle, opacity: pressed ? 0.7 : 1 }]}>
      <Ionicons name={icon} size={18} color={colors.textPrimary} />
    </Pressable>
  )
}

function Kpi({ label, value, detail, tone }: { label: string; value: string; detail?: string | null; tone?: number }) {
  const { colors } = useTheme()
  const toneColor = tone == null || tone === 0 ? colors.textSecondary : tone > 0 ? colors.statusUp : colors.statusDown
  return (
    <View style={[styles.kpi, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
      <Text style={[type.caption, { color: colors.textSecondary }]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[type.title, numeric, { color: colors.textPrimary, fontFamily: fonts.display }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {detail ? <Text style={[type.caption, numeric, { color: toneColor }]}>{detail}</Text> : null}
    </View>
  )
}

function LineTile({ line, money, loading, onMenu, onQuantity }: { line: PricedBinderLine; money: (mxn: number | null | undefined) => string; loading: boolean; onMenu: () => void; onQuantity: (next: number) => void }) {
  const { colors } = useTheme()
  const graded = line.gradingCompany ? gradeBadge(line.gradingCompany, line.grade) : null
  const notice = gradedNotice(line, true)
  return (
    <View style={[styles.tile, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={line.name}
        onPress={() =>
          router.push({
            pathname: '/carta/[id]',
            params: {
              id: line.cardId,
              variant: line.variant,
              name: line.name,
              numberLabel: line.numberLabel,
              setName: line.setName,
              price: line.intercambio == null ? '' : String(line.intercambio),
              imageUrl: line.imageUrl ?? '',
              language: line.language,
            },
          })
        }
        style={styles.tilePress}
      >
        <CardArt card={{ imageUrl: line.imageUrl }} language={line.language} label={line.name} style={styles.tileArt} />
        <Text style={[type.label, { color: colors.textPrimary }]} numberOfLines={1}>
          {line.name}
        </Text>
        <Text style={[type.caption, numeric, { color: colors.textSecondary }]} numberOfLines={1}>
          {[line.numberLabel, line.setName].filter(Boolean).join(' · ')}
        </Text>
        <Text style={[type.caption, { color: colors.textSecondary }]} numberOfLines={1}>
          {[line.variant !== 'normal' ? variantLabel(line.variant) : null, line.condition, line.language].filter(Boolean).join(' · ')}
        </Text>
        <Text style={[type.body, numeric, { color: colors.textPrimary, fontSize: 15 }]}>{loading && line.intercambio == null ? '…' : money(line.intercambio)}</Text>
        {notice ? <Text style={[type.caption, { color: colors.textSecondary }]} numberOfLines={2}>{notice}</Text> : null}
      </Pressable>
      <View style={styles.tileFoot}>
        {graded ? (
          <View style={[styles.slab, { borderColor: colors.borderSubtle, backgroundColor: colors.bgSubtle }]}>
            <Text style={[type.caption, { color: colors.textPrimary, fontFamily: fonts.bold }]}>{graded}</Text>
            {line.quantity > 1 ? <Text style={[type.caption, numeric, { color: colors.textSecondary }]}>{`×${line.quantity}`}</Text> : null}
          </View>
        ) : (
          <QuantityPill quantity={line.quantity} onChange={onQuantity} />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Opciones de ${line.name}`}
          hitSlop={10}
          onPress={onMenu}
          style={({ pressed }) => [styles.more, { backgroundColor: pressed ? colors.bgSurface : colors.bgSubtle, borderColor: colors.borderSubtle }]}
        >
          <Ionicons name="ellipsis-horizontal" size={18} color={colors.textPrimary} />
        </Pressable>
      </View>
    </View>
  )
}

/** `Privada | Pública` compacto, para que no ocupe una fila entera. */
function VisibilitySwitch({ value, busy, onChange }: { value: 'private' | 'public'; busy: boolean; onChange: (next: 'private' | 'public') => void }) {
  const { colors } = useTheme()
  const options = [
    { id: 'private' as const, label: 'Privada', icon: 'lock-closed' as const },
    { id: 'public' as const, label: 'Pública', icon: 'globe-outline' as const },
  ]
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Visibilidad" style={[styles.switch, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle, opacity: busy ? 0.6 : 1 }]}>
      {options.map((option) => {
        const active = option.id === value
        return (
          <Pressable
            key={option.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: active, disabled: busy }}
            disabled={busy}
            hitSlop={{ top: 6, bottom: 6 }}
            onPress={() => onChange(option.id)}
            style={[styles.switchOption, active ? { backgroundColor: colors.accentBg } : null]}
          >
            <Ionicons name={option.icon} size={12} color={active ? colors.accentFg : colors.textSecondary} />
            <Text style={[type.caption, { color: active ? colors.accentFg : colors.textPrimary, fontFamily: active ? fonts.bold : fonts.medium }]}>{option.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/** Mientras llegan los precios: filas grises en lugar de «sin cartas con precio». */
function TopSkeleton() {
  const { colors } = useTheme()
  return (
    <View accessibilityLabel="Cargando precios" style={styles.skeleton}>
      {[0, 1, 2].map((index) => (
        <View key={index} style={styles.topRow}>
          <View style={[styles.topThumb, { backgroundColor: colors.bgSubtle }]} />
          <View style={[styles.bone, { backgroundColor: colors.bgSubtle }]} />
          <View style={[styles.boneShort, { backgroundColor: colors.bgSubtle }]} />
        </View>
      ))}
    </View>
  )
}

function ActionMenu({ menu, onClose }: { menu: { title: string; items: MenuItem[] } | null; onClose: () => void }) {
  const { colors } = useTheme()
  return (
    <Modal visible={menu != null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Cerrar" style={styles.backdrop} onPress={onClose}>
        <View style={[styles.menu, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
          <Text style={[type.label, styles.menuTitle, { color: colors.textSecondary }]} numberOfLines={1}>
            {menu?.title ?? ''}
          </Text>
          {menu?.items.map((item) => (
            <Pressable
              key={item.label}
              accessibilityRole="button"
              onPress={() => {
                onClose()
                // En iOS otro modal no abre mientras este se cierra.
                setTimeout(item.onPress, Platform.OS === 'ios' ? 350 : 0)
              }}
              style={({ pressed }) => [styles.menuItem, pressed ? { backgroundColor: colors.bgSubtle } : null]}
            >
              <Ionicons name={item.icon} size={18} color={item.danger ? colors.statusDown : colors.textPrimary} />
              <Text style={[type.body, { color: item.danger ? colors.statusDown : colors.textPrimary }]}>{item.label}</Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.menuItem, pressed ? { backgroundColor: colors.bgSubtle } : null]}>
            <Ionicons name="close" size={18} color={colors.textSecondary} />
            <Text style={[type.body, { color: colors.textSecondary }]}>Cancelar</Text>
          </Pressable>
        </View>
      </Pressable>
    </Modal>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { gap: space.md, paddingHorizontal: space.lg },
  header: { gap: space.sm, paddingTop: space.xs },
  bar: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, paddingVertical: space.xs },
  back: { alignItems: 'flex-start', height: 44, justifyContent: 'center', width: 32 },
  name: { flex: 1, lineHeight: 28, minWidth: 72 },
  iconAction: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, height: 36, justifyContent: 'center', width: 36 },
  heroTotal: { gap: 4 },
  heroMeta: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  deltaChip: { borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: space.sm, paddingVertical: 2 },
  switch: { borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', padding: 2 },
  switchOption: { alignItems: 'center', borderRadius: radius.pill, flexDirection: 'row', gap: 4, minHeight: 32, paddingHorizontal: space.md },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  kpi: { borderRadius: radius.card, borderWidth: 1, flexBasis: '48%', flexGrow: 1, gap: 2, padding: space.md },
  caps: { letterSpacing: 0.6, textTransform: 'uppercase' },
  summary: { gap: space.md },
  topCard: { borderRadius: radius.container, borderWidth: 1, gap: space.xs, padding: space.lg },
  topRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm, paddingVertical: space.sm },
  topThumb: { aspectRatio: 0.716, borderRadius: 4, width: 32 },
  topText: { flex: 1, minWidth: 0 },
  cardsTools: { gap: space.sm },
  filter: { borderRadius: radius.pill, borderWidth: 1, minHeight: 44, paddingHorizontal: space.lg },
  sorts: { alignItems: 'center', flexDirection: 'row', gap: space.xs },
  sort: { borderRadius: radius.pill, borderWidth: 1, minHeight: 36, justifyContent: 'center', paddingHorizontal: space.md },
  skeleton: { gap: space.xs },
  bone: { borderRadius: 4, flex: 1, height: 12 },
  boneShort: { borderRadius: 4, height: 12, width: 56 },
  column: { gap: space.md },
  tile: { borderRadius: radius.card, borderWidth: 1, flex: 1, justifyContent: 'space-between' },
  tilePress: { gap: 3, padding: space.sm },
  tileArt: { aspectRatio: 0.716, borderRadius: 8, marginBottom: space.xs, width: '100%' },
  tileFoot: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: space.sm, paddingHorizontal: space.sm },
  slab: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: 4, height: 32, paddingHorizontal: space.md },
  more: { alignItems: 'center', borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, height: 36, justifyContent: 'center', width: 36 },
  empty: { alignItems: 'center', paddingVertical: space.xxl },
  emptyText: { paddingVertical: space.xl, textAlign: 'center' },
  moveRow: { alignItems: 'center', borderRadius: radius.card, borderWidth: 1, flexDirection: 'row', gap: space.md, minHeight: 52, paddingHorizontal: space.lg },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.45)', flex: 1, justifyContent: 'flex-end', padding: space.lg },
  menu: { borderRadius: radius.container, borderWidth: 1, paddingVertical: space.sm },
  menuTitle: { paddingHorizontal: space.lg, paddingVertical: space.sm },
  menuItem: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 48, paddingHorizontal: space.lg },
})
