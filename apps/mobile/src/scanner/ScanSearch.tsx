import { exactNameFirst, findPrintedCards } from '@kardexia/shared/catalog/catalogSearch'
import { collectorLabel } from '@kardexia/shared/catalog/collectorNumber'
import { loadSearchQuotes } from '@kardexia/shared/catalog/searchQuotes'
import { getBilingualSets, type CardHit } from '@kardexia/shared/catalog/tcgdex'
import type { CachedQuote } from '@kardexia/shared/pricing/priceHistory'
import type { CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import { hydrateMatch } from '@kardexia/shared/scanner/matchPipeline'
import { useEffect, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { BackLink, Button, LoadError, SHEET_SCROLL } from '../components/ui'
import { usePortfolioMoney } from '../prefs/preferences'
import { numeric, radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'
import { CardPicture, Chip } from './parts'

const PAGE_SIZE = 20
const SEARCH_DELAY_MS = 280

/** Busca en el catálogo sin salir del lote. Elegir una carta reemplaza la de esa ranura. */
export function ScanSearch({
  initialQuery,
  language,
  onBack,
  onPick,
}: {
  initialQuery: string
  language: CardLanguage
  onBack: () => void
  onPick: (hit: CardHit) => void
}) {
  const { colors } = useTheme()
  const [query, setQuery] = useState(initialQuery)
  const [japanese, setJapanese] = useState(language === 'JP')
  const [result, setResult] = useState<{ key: string; found: CardHit[] | null; error: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [hydrated, setHydrated] = useState<{ key: string; hits: CardHit[] } | null>(null)
  const [pages, setPages] = useState({ key: '', count: 1 })
  const searchLanguage: CardLanguage = japanese ? 'JP' : language === 'JP' ? 'ES-LATAM' : language
  const text = query.trim()
  const key = text.length < 2 ? '' : `${searchLanguage}|${text}`
  const current = result?.key === key ? result : null
  const found = current?.found ?? null
  const error = current?.error ?? ''
  const searching = key !== '' && !current
  const shown = PAGE_SIZE * (pages.key === key ? pages.count : 1)
  const visible = (found ?? []).slice(0, shown)
  const visibleKey = `${key}|${shown}`
  const hits = hydrated?.key === visibleKey ? hydrated.hits : visible
  const money = usePortfolioMoney()
  const [quotes, setQuotes] = useState<{ key: string; map: Map<string, CachedQuote>; done: boolean } | null>(null)
  const priced = quotes?.key === visibleKey ? quotes : null

  useEffect(() => {
    if (!key) return
    let active = true
    const timer = setTimeout(() => {
      void getBilingualSets()
        .catch(() => [])
        .then(async (sets) => exactNameFirst(await findPrintedCards(text, sets, searchLanguage), text, sets))
        .then((next) => {
          if (active) setResult({ key, found: next, error: '' })
        })
        .catch(() => {
          if (active) setResult({ key, found: null, error: 'No pude buscar en el catálogo. Revisa tu conexión e intenta otra vez.' })
        })
    }, SEARCH_DELAY_MS)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [key, text, searchLanguage, attempt])

  useEffect(() => {
    const candidates = (found ?? []).slice(0, shown)
    if (candidates.length === 0) return
    let active = true
    void hydrateMatch({ selected: null, confidence: 'review', candidates })
      .then((match) => {
        if (active) setHydrated({ key: visibleKey, hits: match.candidates })
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [found, shown, visibleKey])

  // El mismo precio que Explorar y la ficha para las cartas visibles.
  useEffect(() => {
    const candidates = (found ?? []).slice(0, shown)
    if (candidates.length === 0) return
    let active = true
    loadSearchQuotes(candidates, searchLanguage, (map) => {
      if (active) setQuotes({ key: visibleKey, map, done: false })
    }, { sheetPrices: true })
      .then((map) => {
        if (active) setQuotes({ key: visibleKey, map, done: true })
      })
      .catch(() => {
        if (active) setQuotes((current) => (current?.key === visibleKey ? { ...current, done: true } : current))
      })
    return () => {
      active = false
    }
  }, [found, shown, visibleKey, searchLanguage])

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <BackLink onPress={onBack} />
        <Text accessibilityRole="header" style={[type.title, { color: colors.textPrimary }]}>
          Buscar carta
        </Text>
      </View>
      <TextInput
        value={query}
        onChangeText={setQuery}
        autoFocus={!initialQuery}
        placeholder="Nombre, número (4/102) o set"
        accessibilityLabel="Nombre, número o set"
        placeholderTextColor={colors.textSecondary}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
        style={[styles.input, type.body, { color: colors.textPrimary, backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}
      />
      <View accessibilityRole="radiogroup" accessibilityLabel="Catálogo" style={styles.row}>
        <Chip label="ES / EN" active={!japanese} onPress={() => setJapanese(false)} />
        <Chip label="JP" active={japanese} onPress={() => setJapanese(true)} />
        {searching ? <ActivityIndicator size="small" color={colors.accentText} /> : null}
      </View>
      {error ? (
        <LoadError
          message={error}
          onRetry={() => {
            setResult(null)
            setAttempt((value) => value + 1)
          }}
        />
      ) : found?.length === 0 && !searching ? (
        <Text style={[type.body, { color: colors.textSecondary }]}>No encontré cartas con esa búsqueda.</Text>
      ) : !key ? (
        <Text style={[type.body, { color: colors.textSecondary }]}>Escribe al menos 2 letras.</Text>
      ) : null}
      <FlatList
        data={hits}
        keyExtractor={(hit) => hit.id}
        {...SHEET_SCROLL}
        style={{ opacity: searching ? 0.6 : 1 }}
        renderItem={({ item: hit }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${hit.name}, ${hit.setName}, ${collectorLabel(hit.numberLabel) || hit.numberLabel}`}
            onPress={() => onPick(hit)}
            style={[styles.hit, { borderBottomColor: colors.borderSubtle }]}
          >
            <CardPicture hit={hit} language={searchLanguage} label={hit.name} style={styles.thumb} />
            <View style={styles.hitText}>
              <Text style={[type.label, { color: colors.textPrimary }]} numberOfLines={1}>
                {hit.name}
              </Text>
              <Text style={[type.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                {hit.setName}
              </Text>
              <Text style={[type.caption, numeric, { color: colors.textSecondary }]}>{collectorLabel(hit.numberLabel) || hit.numberLabel}</Text>
            </View>
            <Text style={[type.label, numeric, { color: colors.textPrimary }]}>
              {priceText(priced?.map.get(hit.id), priced?.done === true, money)}
            </Text>
          </Pressable>
        )}
        ListFooterComponent={
          found && found.length > shown ? <Button label="Ver más" variant="ghost" onPress={() => setPages({ key, count: shown / PAGE_SIZE + 1 })} /> : undefined
        }
      />
    </View>
  )
}

/** `…` hasta tener el precio de la ficha: el guardado puede ser de otro día. */
function priceText(quote: CachedQuote | undefined, done: boolean, money: (mxn: number) => string): string {
  if (!done && !quote?.current) return '…'
  return quote?.priceMxn == null ? '—' : money(quote.priceMxn)
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: space.md },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  input: { borderRadius: radius.card, borderWidth: 1, minHeight: 48, paddingHorizontal: space.md },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  hit: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: space.md, paddingVertical: space.sm },
  thumb: { borderRadius: 6, height: 64, width: 46 },
  hitText: { flex: 1, gap: 2, minWidth: 0 },
})
