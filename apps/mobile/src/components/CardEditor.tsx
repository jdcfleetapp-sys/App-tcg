import { readCardDraft, type CardEditorForm } from '@kardexia/shared/collection/binderCopies'
import { gradedNotice, type PricedBinderLine } from '@kardexia/shared/collection/binderPricing'
import { CONDITIONS } from '@kardexia/shared/catalog/conditions'
import { GRADING_COMPANIES, gradesFor, type GradingCompany } from '@kardexia/shared/catalog/grading'
import { variantLabel, type CardVariantPrice } from '@kardexia/shared/pricing/cardVariants'
import { useRef, useState, type ComponentRef } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { saveCard } from '../collection/binderStore'
import { friendlyError } from '../scanner/scanErrors'
import { radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'
import { Choices, Sheet } from './kit'
import { Button, Notice } from './ui'

function formFor(line: PricedBinderLine): CardEditorForm {
  return {
    language: line.language,
    condition: line.condition,
    variant: line.variant,
    quantity: String(line.quantity),
    paid: line.pricePaid != null ? String(line.pricePaid) : '',
    gradingCompany: line.gradingCompany ?? null,
    grade: line.grade ?? '',
    certNumber: line.certNumber ?? '',
    gradedValue: line.gradedValueMxn != null ? String(line.gradedValueMxn) : '',
    notes: line.notes ?? '',
  }
}

/** «Editar carta» de la carpeta: valida igual que la web y guarda todas las columnas, también las notas. */
export function CardEditor({ line, variants, onClose }: { line: PricedBinderLine | null; variants: CardVariantPrice[]; onClose: () => void }) {
  return (
    <Sheet visible={line != null} title="Editar carta" onClose={onClose}>
      {line ? <EditorBody key={line.id} line={line} variants={variants} onClose={onClose} /> : null}
    </Sheet>
  )
}

function EditorBody({ line, variants, onClose }: { line: PricedBinderLine; variants: CardVariantPrice[]; onClose: () => void }) {
  const { colors } = useTheme()
  const [form, setForm] = useState<CardEditorForm>(() => formFor(line))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const gradedInput = useRef<ComponentRef<typeof TextInput>>(null)
  const set = <K extends keyof CardEditorForm>(key: K, value: CardEditorForm[K]) => setForm((current) => ({ ...current, [key]: value }))
  const variantOptions = [...new Set([...variants.map((item) => item.id), form.variant])].map((id) => ({ value: id, label: variantLabel(id) }))
  const notice = form.gradingCompany ? gradedNotice({ gradedAsRaw: !form.gradedValue.trim(), intercambio: line.intercambio }, true) : null

  async function save() {
    const result = readCardDraft(form)
    if ('error' in result) {
      setError(result.error)
      return
    }
    setBusy(true)
    setError(null)
    try {
      await saveCard(line.id, result.draft)
      onClose()
    } catch (reason) {
      setError(friendlyError(reason, 'No pude guardar la carta.'))
    } finally {
      setBusy(false)
    }
  }

  const input = [type.body, styles.input, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle, color: colors.textPrimary }]
  const label = [type.caption, styles.caps, { color: colors.textSecondary }]

  return (
    <View style={styles.body}>
      <Text style={[type.title, { color: colors.textPrimary }]} numberOfLines={2}>
        {line.name}
      </Text>
      <Text style={[type.caption, { color: colors.textSecondary }]}>{[line.numberLabel, line.setName].filter(Boolean).join(' · ')}</Text>
      <Choices label="Condición" options={CONDITIONS.map((item) => ({ value: item, label: item }))} value={form.condition} onChange={(value) => set('condition', value)} />
      <Choices
        label="Idioma"
        options={[
          { value: 'ES-LATAM' as const, label: 'ES-LATAM' },
          { value: 'EN' as const, label: 'EN' },
          ...(line.language === 'JP' ? [{ value: 'JP' as const, label: 'JP' }] : []),
        ]}
        value={form.language}
        onChange={(value) => set('language', value)}
      />
      {variantOptions.length > 1 ? <Choices label="Variante" options={variantOptions} value={form.variant} onChange={(value) => set('variant', value)} /> : null}
      <View style={styles.row}>
        <View style={styles.half}>
          <Text style={label}>Cantidad</Text>
          <TextInput value={form.quantity} onChangeText={(value) => set('quantity', value)} keyboardType="number-pad" accessibilityLabel="Cantidad" style={input} />
        </View>
        <View style={styles.half}>
          <Text style={label}>Costo por copia (MXN)</Text>
          <TextInput value={form.paid} onChangeText={(value) => set('paid', value)} keyboardType="decimal-pad" placeholder="Opcional" placeholderTextColor={colors.textSecondary} accessibilityLabel="Cuánto pagaste" style={input} />
        </View>
      </View>
      <View style={styles.field}>
        <Text style={label}>Notas</Text>
        <TextInput
          value={form.notes}
          onChangeText={(value) => set('notes', value)}
          multiline
          maxLength={500}
          placeholder="Dónde la compraste, a quién se la cambiaste…"
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel="Notas"
          style={[input, styles.notes]}
        />
      </View>

      <View style={[styles.graded, { borderColor: colors.borderSubtle }]}>
        <Text style={[type.label, styles.caps, { color: colors.textPrimary }]}>Gradeada</Text>
        <Choices
          options={[{ value: 'raw', label: 'Sin gradear' }, ...GRADING_COMPANIES.map((company) => ({ value: company, label: company }))]}
          value={form.gradingCompany ?? 'raw'}
          onChange={(value) => {
            if (value === 'raw') {
              setForm((current) => ({ ...current, gradingCompany: null, grade: '', certNumber: '', gradedValue: '' }))
              return
            }
            const company = value as GradingCompany
            setForm((current) => ({ ...current, gradingCompany: company, grade: current.gradingCompany === company && current.grade ? current.grade : (gradesFor(company)[0] ?? '10') }))
          }}
        />
        {form.gradingCompany ? (
          <>
            <Choices label="Grado" options={gradesFor(form.gradingCompany).map((item) => ({ value: item, label: item }))} value={form.grade} onChange={(value) => set('grade', value)} />
            <View style={styles.row}>
              <View style={styles.half}>
                <Text style={label}>Certificado</Text>
                <TextInput value={form.certNumber} onChangeText={(value) => set('certNumber', value)} autoCapitalize="characters" placeholder="Opcional" placeholderTextColor={colors.textSecondary} accessibilityLabel="Número de certificado" style={input} />
              </View>
              <View style={styles.half}>
                <Text style={label}>Valor estimado (MXN)</Text>
                <TextInput ref={gradedInput} value={form.gradedValue} onChangeText={(value) => set('gradedValue', value)} keyboardType="decimal-pad" placeholder="Opcional" placeholderTextColor={colors.textSecondary} accessibilityLabel="Valor estimado del slab" style={input} />
              </View>
            </View>
            {notice ? (
              <View style={[styles.notice, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}>
                <Text style={[type.caption, { color: colors.textSecondary }]}>{notice}</Text>
                <Pressable accessibilityRole="button" hitSlop={6} onPress={() => gradedInput.current?.focus()}>
                  <Text style={[type.label, { color: colors.accentText }]}>Ingresa valor manual</Text>
                </Pressable>
              </View>
            ) : null}
          </>
        ) : null}
      </View>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label="Guardar" busy={busy} onPress={() => void save()} />
    </View>
  )
}

const styles = StyleSheet.create({
  body: { gap: space.lg },
  caps: { letterSpacing: 0.6, textTransform: 'uppercase' },
  row: { flexDirection: 'row', gap: space.md },
  half: { flex: 1, gap: space.xs },
  field: { gap: space.xs },
  input: { borderRadius: radius.card, borderWidth: 1, minHeight: 44, paddingHorizontal: space.md, paddingVertical: space.sm },
  notes: { minHeight: 80, textAlignVertical: 'top' },
  graded: { borderRadius: radius.card, borderWidth: 1, gap: space.md, padding: space.md },
  notice: { borderRadius: radius.card, borderWidth: 1, gap: space.xs, padding: space.sm },
})
