import Ionicons from '@expo/vector-icons/Ionicons'
import { binderSharePath, visibilityNote } from '@kardexia/shared/collection/binderShare'
import { gradedNotice, paidPerformance, progressLabel, topBinderLines, unpricedNote, type PricedBinderLine } from '@kardexia/shared/collection/binderPricing'
import { gradeBadge } from '@kardexia/shared/catalog/grading'
import { matchesSearchQuery } from '@kardexia/shared/catalog/tcgdex'
import { formatPercent, withSign } from '@kardexia/shared/pricing/currency'
import { portfolioHistoryView, priceChange, type HistoryRange } from '@kardexia/shared/pricing/priceChange'
import { PRICE_LEVEL_LABEL } from '@kardexia/shared/pricing/priceLevels'
import { plural } from '@kardexia/shared/text/plural'
import * as Clipboard from 'expo-clipboard'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useMemo, useState, type ComponentProps } from 'react'
import { ActivityIndicator, Alert, FlatList, Modal, Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { changeQuantity, deleteFolder, moveCard, openBinder, removeCard, setFolderVisibility, useBinders } from '../../collection/binderStore'
import { useBinderHistory, useBinderQuotes } from '../../collection/useBinderQuotes'
import { CardEditor } from '../../components/CardEditor'
import { FolderForm } from '../../components/FolderForm'
import { CardArt, HelpButton, QuantityPill, Sheet, useGridCell } from '../../components/kit'
import { PriceChart } from '../../components/PriceChart'
import { Notice } from '../../components/ui'
import { WEB_ORIGIN } from '../../lib/platform'
import { useMoney, usePreferences } from '../../prefs/preferences'
import { friendlyError } from '../../scanner/scanErrors'
import { Segmented } from '../../scanner/parts'
import { fonts, numeric, radius, space, type } from '../../theme/tokens'
import { useTheme } from '../../theme/useTheme'

type Tab = 'resumen' | 'cartas'
type MenuItem = { label: string; icon: ComponentProps<typeof Ionicons>['name']; danger?: boolean; onPress: () => void }

export default function FolderScreen() {
  const params = useLocalSearchParams<{ id: string }>()
  const binderId = String(params.id ?? '')
  const { colors } = useTheme()
  const { currency } = usePreferences()
  const money = useMoney()
  const state = useBinders()
  const binder = state.binders.find((item) => item.id === binderId) ?? null
  const isOpen = state.activeId === binderId
  const cards = useMemo(() => (isOpen ? state.cards : []), [isOpen, state.cards])
  const quotes = useBinderQuotes(cards)
  const history = useBinderHistory(quotes.lines)
  const [range, setRange] = useState<HistoryRange>('3M')
  const [tab, setTab] = useState<Tab>('resumen')
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null)
  const [infoOpen, setInfoOpen] = useState(false)
  const [menu, setMenu] = useState<{ title: string; items: MenuItem[] } | null>(null)
  const [editing, setEditing] = useState<PricedBinderLine | null>(null)
  const [moving, setMoving] = useState<PricedBinderLine | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [visibilityBusy, setVisibilityBusy] = useState(false)
  const cell = useGridCell()

  useEffect(() => {
    if (binderId) void openBinder(binderId)
  }, [binderId])

  const view = useMemo(() => portfolioHistoryView(history.series ?? [], range), [history.series, range])
  const variation = history.status === 'ready' ? priceChange(view.points) : null
  const unique = useMemo(() => new Set(quotes.lines.map((line) => line.cardId)).size, [quotes.lines])
  const performance = useMemo(() => paidPerformance(quotes.lines), [quotes.lines])
  const top = useMemo(() => topBinderLines(quotes.lines), [quotes.lines])
  const shown = useMemo(() => {
    const filtered = quotes.lines.filter((line) => !query.trim() || matchesSearchQuery(query, [line.name, line.numberLabel, line.setName]))
    return filtered.sort((a, b) => {
      if (a.intercambio == null && b.intercambio == null) return a.name.localeCompare(b.name, 'es')
      if (a.intercambio == null) return 1
      if (b.intercambio == null) return -1
      return b.intercambio - a.intercambio
    })
  }, [query, quotes.lines])
  const ready = isOpen && state.cardsReady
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
    Alert.alert('Eliminar carpeta', `Se borrará «${binder.name}» con todas sus cartas. No se puede deshacer.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: () =>
          void run(async () => {
            await deleteFolder(binder.id)
            router.back()
          }, 'No pude eliminar la carpeta.'),
      },
    ])
  }

  function confirmRemove(line: PricedBinderLine) {
    Alert.alert('Quitar carta', `¿Quitar ${line.name} de esta carpeta?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Quitar', style: 'destructive', onPress: () => void run(() => removeCard(line.id), 'No pude quitar la carta.') },
    ])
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
        <Pressable accessibilityRole="button" accessibilityLabel="Volver" hitSlop={10} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text accessibilityRole="header" style={[type.title, styles.name, { color: colors.textPrimary }]} numberOfLines={1}>
          {binder?.name ?? 'Carpeta'}
        </Text>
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
      {binder ? (
        <View style={styles.visibility}>
          <View style={styles.visibilityToggle}>
            <Segmented
              options={[
                { value: 'private', label: 'Privada' },
                { value: 'public', label: 'Pública' },
              ]}
              value={binder.is_public ? 'public' : 'private'}
              onChange={chooseVisibility}
            />
          </View>
          <HelpButton icon="info" label="Qué ve quien tiene el enlace" onPress={() => setInfoOpen(true)} />
        </View>
      ) : null}
      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      <View style={styles.kpis}>
        <Kpi label={`${PRICE_LEVEL_LABEL.mercado} · ${currency}`} value={ready ? money(quotes.totals.intercambio) : '…'} detail={variation ? `${formatPercent(variation.deltaPct)} · ${range}` : null} tone={variation?.deltaMxn} />
        <Kpi label={PRICE_LEVEL_LABEL.trato} value={ready ? money(quotes.totals.efectivo) : '…'} />
        <Kpi label="Progreso" value={ready ? plural(unique, 'carta') : '…'} detail={ready ? progressLabel(quotes.totals.quantity, unique).split(' · ')[0]! : null} />
        <Kpi
          label="Ganancia vs Costo"
          value={!ready ? '…' : performance.gainMxn == null ? '—' : withSign(performance.gainMxn, money)}
          detail={!ready ? null : performance.gainPct == null ? 'Registra lo que pagaste' : `${performance.gainPct > 0 ? '+' : ''}${performance.gainPct}%`}
          tone={performance.gainMxn ?? undefined}
        />
      </View>
      <Segmented
        options={[
          { value: 'resumen', label: 'Resumen' },
          { value: 'cartas', label: 'Cartas' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {quotes.refreshing ? (
        <Text style={[type.caption, { color: colors.textSecondary }]}>Actualizando precios…</Text>
      ) : quotes.totals.unpriced > 0 ? (
        <Text style={[type.caption, { color: colors.textSecondary }]}>{unpricedNote(quotes.totals.unpriced)}</Text>
      ) : null}
      {tab === 'resumen' ? (
        <View style={styles.summary}>
          <PriceChart
            title="Evolución del portafolio"
            points={view.points}
            status={history.status}
            range={range}
            onRange={setRange}
            currency={currency}
            fx={quotes.fx}
            money={money}
            emptyNote="Historial de carpeta en construcción — se actualiza diariamente"
            note={view.points.length >= 2 && view.compared < view.total ? `La variación compara ${view.compared} de ${plural(view.total, 'carta')}: las que tienen precio guardado al inicio y al final del periodo.` : undefined}
          />
          <View style={[styles.topCard, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
            <Text style={[type.label, styles.caps, { color: colors.textPrimary }]}>Más valiosas</Text>
            {top.length === 0 ? (
              <Text style={[type.body, { color: colors.textSecondary }]}>{ready ? 'Todavía no hay cartas con precio.' : 'Cargando…'}</Text>
            ) : (
              top.map((line, index) => (
                <Pressable
                  key={line.id}
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/carta/[id]', params: { id: line.cardId, variant: line.variant } })}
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
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Filtrar cartas"
          placeholderTextColor={colors.textSecondary}
          autoCorrect={false}
          accessibilityLabel="Filtrar cartas"
          style={[type.body, styles.filter, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle, color: colors.textPrimary }]}
        />
      )}
    </View>
  )

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <FlatList
        data={tab === 'cartas' && ready ? shown : []}
        key={tab}
        numColumns={2}
        keyExtractor={(line) => line.id}
        columnWrapperStyle={styles.column}
        contentContainerStyle={styles.list}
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
          tab !== 'cartas' ? undefined : !ready ? (
            <View style={styles.empty}>
              <ActivityIndicator color={colors.accentText} />
            </View>
          ) : (
            <Text style={[type.body, styles.emptyText, { color: colors.textSecondary }]}>
              {quotes.lines.length === 0 ? 'Esta carpeta está vacía. Agrega cartas desde Explorar o el escáner.' : 'Ninguna carta coincide.'}
            </Text>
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
      <Pressable accessibilityRole="button" accessibilityLabel={line.name} onPress={() => router.push({ pathname: '/carta/[id]', params: { id: line.cardId, variant: line.variant } })} style={styles.tilePress}>
        <CardArt card={{ imageUrl: line.imageUrl }} language={line.language} label={line.name} style={styles.tileArt} />
        <Text style={[type.label, { color: colors.textPrimary }]} numberOfLines={1}>
          {line.name}
        </Text>
        <Text style={[type.caption, { color: colors.textSecondary }]} numberOfLines={1}>
          {[line.numberLabel, line.condition, line.language].filter(Boolean).join(' · ')}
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
        <Pressable accessibilityRole="button" accessibilityLabel={`Opciones de ${line.name}`} hitSlop={8} onPress={onMenu} style={[styles.more, { borderColor: colors.borderSubtle }]}>
          <Ionicons name="ellipsis-horizontal" size={16} color={colors.textPrimary} />
        </Pressable>
      </View>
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
                // En iOS otro modal o un Alert no abre mientras este se cierra.
                setTimeout(item.onPress, Platform.OS === 'ios' ? 350 : 0)
              }}
              style={({ pressed }) => [styles.menuItem, pressed ? { backgroundColor: colors.bgSubtle } : null]}
            >
              <Ionicons name={item.icon} size={18} color={item.danger ? colors.statusDown : colors.textPrimary} />
              <Text style={[type.body, { color: item.danger ? colors.statusDown : colors.textPrimary }]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      </Pressable>
    </Modal>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { gap: space.md, paddingBottom: space.xxl, paddingHorizontal: space.lg },
  header: { gap: space.md, paddingTop: space.sm },
  bar: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  name: { flex: 1, marginLeft: space.xs },
  iconAction: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, height: 36, justifyContent: 'center', width: 36 },
  visibility: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  visibilityToggle: { width: 220 },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  kpi: { borderRadius: radius.card, borderWidth: 1, flexBasis: '48%', flexGrow: 1, gap: 2, padding: space.md },
  caps: { letterSpacing: 0.6, textTransform: 'uppercase' },
  summary: { gap: space.md },
  topCard: { borderRadius: radius.container, borderWidth: 1, gap: space.xs, padding: space.lg },
  topRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm, paddingVertical: space.sm },
  topThumb: { aspectRatio: 0.716, borderRadius: 4, width: 32 },
  topText: { flex: 1, minWidth: 0 },
  filter: { borderRadius: radius.pill, borderWidth: 1, minHeight: 44, paddingHorizontal: space.lg },
  column: { gap: space.md },
  tile: { borderRadius: radius.card, borderWidth: 1, flex: 1, justifyContent: 'space-between' },
  tilePress: { gap: 3, padding: space.sm },
  tileArt: { aspectRatio: 0.716, borderRadius: 8, marginBottom: space.xs, width: '100%' },
  tileFoot: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: space.sm, paddingHorizontal: space.sm },
  slab: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: 4, height: 32, paddingHorizontal: space.md },
  more: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, height: 32, justifyContent: 'center', width: 32 },
  empty: { alignItems: 'center', paddingVertical: space.xxl },
  emptyText: { paddingVertical: space.xl, textAlign: 'center' },
  moveRow: { alignItems: 'center', borderRadius: radius.card, borderWidth: 1, flexDirection: 'row', gap: space.md, minHeight: 52, paddingHorizontal: space.lg },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.45)', flex: 1, justifyContent: 'flex-end', padding: space.lg },
  menu: { borderRadius: radius.container, borderWidth: 1, paddingVertical: space.sm },
  menuTitle: { paddingHorizontal: space.lg, paddingVertical: space.sm },
  menuItem: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 48, paddingHorizontal: space.lg },
})
