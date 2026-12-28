import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { CONDITIONS } from '@kardexia/shared/catalog/conditions'
import { findPrintedCards } from '@kardexia/shared/catalog/catalogSearch'
import { getBilingualSets, type CardHit } from '@kardexia/shared/catalog/tcgdex'
import type { ListingPhotoAsset } from '@kardexia/shared'
import type { CardCondition, CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as Crypto from 'expo-crypto'
import * as ImagePicker from 'expo-image-picker'
import { Image } from 'expo-image'
import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Body, Button, Card, Field, LoadError, Notice } from '../components/ui'
import { createListing, saveStoreWhatsapp } from './api'
import { listingDraftIssue, MOBILE_SEALED_TYPES, parseListingPrice, parseListingStock, readPurchaseUrl } from './listingDraft'
import { uploadListingPhoto } from './listingPhotos'
import { prefillStoreContact, shouldSaveStoreWhatsapp, storeMissingText, whatsappDigits, type StoreContact } from './storeContact'
import { radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'

const GRADERS = ['PSA', 'BGS', 'CGC', 'TAG', 'SGC', 'ACE', 'Otra'] as const
const GRADES = ['10 Black Label', '10', '9.5', '9', '8.5', '8', '7', '6', '5', '4', '3', '2', '1'] as const
const PHOTOS_MAX = 4

type PhotoDraft = { key: string; uri: string }

export function NewListingForm({
  userId,
  email,
  contact,
  contactFailed,
  onRetryContact,
  onCreated,
}: {
  userId: string
  email: string | null
  contact: StoreContact | null
  contactFailed: boolean
  onRetryContact: () => void
  onCreated: () => Promise<void>
}) {
  const store = prefillStoreContact(contact ?? {})
  const [category, setCategory] = useState<'card' | 'sealed'>('card')
  const [title, setTitle] = useState('')
  const [price, setPrice] = useState('')
  const [stock, setStock] = useState('1')
  const [language, setLanguage] = useState<CardLanguage>('ES-LATAM')
  const [condition, setCondition] = useState<CardCondition>('NM')
  const [variant, setVariant] = useState('')
  const [graded, setGraded] = useState(false)
  const [grader, setGrader] = useState<(typeof GRADERS)[number]>('PSA')
  const [grade, setGrade] = useState<(typeof GRADES)[number]>('10')
  const [sealedType, setSealedType] = useState<(typeof MOBILE_SEALED_TYPES)[number][0]>('ETB')
  // `null` = sin tocar: muestra lo guardado en la tienda, también si llega con el formulario ya abierto.
  const [typedWhatsapp, setTypedWhatsapp] = useState<string | null>(null)
  const [typedUrl, setTypedUrl] = useState<string | null>(null)
  const whatsapp = typedWhatsapp ?? store.whatsapp
  const purchaseUrl = typedUrl ?? store.purchaseUrl
  const storeMissing = contact != null && !contact.registered
  const [hits, setHits] = useState<CardHit[]>([])
  const [picked, setPicked] = useState<CardHit | null>(null)
  const [photos, setPhotos] = useState<PhotoDraft[]>([])
  const [saving, setSaving] = useState(false)
  const [issue, setIssue] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)

  useEffect(() => {
    if (category !== 'card') return
    const term = title.trim()
    if (term.length < 2) return
    let live = true
    void getBilingualSets()
      .then((sets) => findPrintedCards(term, sets, language))
      .then((rows) => {
        if (live) setHits(rows.slice(0, 6))
      })
      .catch(() => {
        if (live) setHits([])
      })
    return () => {
      live = false
    }
  }, [title, language, category])

  const draftIssue = listingDraftIssue({
    category,
    title,
    picked: Boolean(picked),
    sealedType,
    price,
    stock,
    purchaseUrl,
    photos: photos.length,
  })

  async function pickPhoto(from: 'camera' | 'gallery') {
    if (photos.length >= PHOTOS_MAX) return
    const permission = from === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!permission.granted) {
      setIssue(from === 'camera' ? 'Activa el permiso de cámara para tomar la foto.' : 'Activa el permiso de galería para elegir la foto.')
      return
    }
    const result =
      from === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 })
    const uri = result.canceled ? null : result.assets[0]?.uri
    if (!uri) return
    setPhotos((current) => [...current, { key: Crypto.randomUUID(), uri }].slice(0, PHOTOS_MAX))
    setIssue(null)
  }

  async function saveNew() {
    setOk(null)
    const problem = listingDraftIssue({
      category,
      title,
      picked: Boolean(picked),
      sealedType,
      price,
      stock,
      purchaseUrl,
      photos: photos.length,
    })
    if (problem) {
      setIssue(problem)
      return
    }
    const priceMxn = parseListingPrice(price)
    const stockCount = parseListingStock(stock)
    const link = readPurchaseUrl(purchaseUrl)
    if (priceMxn == null || stockCount == null || link === undefined) {
      setIssue(problem ?? 'Revisa precio, stock y enlace.')
      return
    }
    const newWhatsapp = contact != null && !storeMissing && shouldSaveStoreWhatsapp(store.whatsapp, whatsapp)
    const digits = whatsappDigits(whatsapp)
    if (newWhatsapp && !digits) {
      setIssue('El WhatsApp lleva de 10 a 15 dígitos, con lada.')
      return
    }
    setSaving(true)
    setIssue(null)
    const listingId = Crypto.randomUUID()
    try {
      // Va antes: la base copia a la publicación el número guardado en la tienda.
      if (newWhatsapp && digits) await saveStoreWhatsapp(userId, digits)
      const uploaded: ListingPhotoAsset[] = []
      for (const photo of photos) uploaded.push(await uploadListingPhoto(photo.uri, userId, listingId))
      const cardTitle = picked?.name || title.trim()
      await createListing({
        id: listingId,
        userId,
        category,
        title: category === 'card' ? cardTitle : title.trim(),
        cardId: category === 'card' ? picked!.id : null,
        setName: category === 'card' ? picked!.setName : null,
        localId: category === 'card' ? picked!.localId : null,
        officialImageUrl: category === 'card' ? picked!.imageUrl : null,
        binderCardId: null,
        language,
        condition: category === 'card' && !graded ? condition : null,
        variant: category === 'card' ? variant.trim() || 'normal' : 'normal',
        isGraded: category === 'card' && graded,
        gradingCompany: category === 'card' && graded ? grader : null,
        grade: category === 'card' && graded ? grade : null,
        sealedType: category === 'sealed' ? sealedType : null,
        packCount: null,
        description: null,
        priceMxn,
        stock: stockCount,
        purchaseUrl: link,
        photos: uploaded,
        state: null,
        city: null,
        deliveryPersonal: true,
        deliveryShipping: true,
        deliveryPickup: false,
      })
      setTitle('')
      setPrice('')
      setStock('1')
      setPicked(null)
      setHits([])
      setPhotos([])
      setVariant('')
      setGraded(false)
      setOk('Publicación creada.')
      await onCreated()
      setTypedWhatsapp(null)
    } catch (reason) {
      setIssue(friendlyError(reason, 'No pude crear la publicación.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <Body>Nueva publicación</Body>
      <ChoiceRow options={[['card', 'Carta'], ['sealed', 'Sellado']]} value={category} onChange={(value) => setCategory(value as 'card' | 'sealed')} />
      {category === 'card' ? (
        <>
          <Field
            label="Carta *"
            value={title}
            onChangeText={(value) => {
              setTitle(value)
              setPicked(null)
              setIssue(null)
            }}
            placeholder="Nombre, número o set"
          />
          {picked ? <Body muted>{`${picked.name} · ${picked.numberLabel} · ${picked.setName}`}</Body> : null}
          {title.trim().length >= 2 && hits.length > 0 && !picked
            ? hits.map((hit) => (
                <Pressable
                  key={hit.id}
                  accessibilityRole="button"
                  onPress={() => {
                    setPicked(hit)
                    setTitle(hit.name)
                    setIssue(null)
                  }}
                  style={styles.hit}
                >
                  <Body>{`${hit.name} · ${hit.numberLabel}`}</Body>
                  <Body muted>{hit.setName}</Body>
                </Pressable>
              ))
            : null}
          <Body muted>Idioma</Body>
          <ChoiceRow options={[['ES-LATAM', 'ES-LATAM'], ['EN', 'EN'], ['JP', 'JP']]} value={language} onChange={(value) => setLanguage(value as CardLanguage)} />
          <ChoiceRow
            options={[
              ['raw', 'Sin gradear'],
              ['graded', 'Gradeada'],
            ]}
            value={graded ? 'graded' : 'raw'}
            onChange={(value) => setGraded(value === 'graded')}
          />
          {graded ? (
            <>
              <Body muted>Compañía</Body>
              <ChoiceRow options={GRADERS.map((item) => [item, item])} value={grader} onChange={(value) => setGrader(value as typeof grader)} />
              <Body muted>Grado</Body>
              <ChoiceRow options={GRADES.filter((item) => item !== '10 Black Label' || grader === 'BGS').map((item) => [item, item])} value={grade} onChange={(value) => setGrade(value as typeof grade)} />
            </>
          ) : (
            <>
              <Body muted>Condición</Body>
              <ChoiceRow options={CONDITIONS.map((item) => [item, item])} value={condition} onChange={(value) => setCondition(value as CardCondition)} />
            </>
          )}
          <Field label="Variante (opcional)" value={variant} onChangeText={setVariant} placeholder="Normal, Reverse, Holo…" />
        </>
      ) : (
        <>
          <Field label="Título del producto *" value={title} onChangeText={setTitle} placeholder="ETB 151" />
          <Body muted>Tipo de sellado</Body>
          <ChoiceRow options={MOBILE_SEALED_TYPES.map(([id, label]) => [id, label])} value={sealedType} onChange={(value) => setSealedType(value as typeof sealedType)} />
          <Body muted>Idioma</Body>
          <ChoiceRow options={[['ES-LATAM', 'ES-LATAM'], ['EN', 'EN'], ['JP', 'JP']]} value={language} onChange={(value) => setLanguage(value as CardLanguage)} />
        </>
      )}
      <Field label="Precio (MXN) *" value={price} onChangeText={setPrice} keyboardType="numeric" />
      <Field label="Stock" value={stock} onChangeText={setStock} keyboardType="numeric" />
      <Field
        label="WhatsApp"
        value={whatsapp}
        onChangeText={setTypedWhatsapp}
        editable={contact != null && !storeMissing}
        keyboardType="phone-pad"
        placeholder={storeMissing ? 'Sin WhatsApp guardado' : contact == null && !contactFailed ? 'Cargando…' : 'WhatsApp de la tienda'}
      />
      {store.whatsappFromStore && whatsapp.trim() === store.whatsapp ? <Body muted>Precargado de tu tienda</Body> : null}
      {storeMissing ? <Body muted>{storeMissingText(email)}</Body> : null}
      {contactFailed ? <LoadError message="No pude leer el WhatsApp de tu tienda." onRetry={onRetryContact} /> : null}
      <Field label="Enlace de contacto" value={purchaseUrl} onChangeText={setTypedUrl} placeholder="tutienda.com/producto" autoCapitalize="none" />
      <Body muted>{`Fotos (${photos.length}/${PHOTOS_MAX})`}</Body>
      <View style={styles.photos}>
        {photos.map((photo) => (
          <Pressable key={photo.key} accessibilityRole="button" accessibilityLabel="Quitar foto" disabled={saving} onPress={() => setPhotos((current) => current.filter((item) => item.key !== photo.key))}>
            <Image source={{ uri: photo.uri }} style={styles.photo} contentFit="cover" />
            <View style={styles.photoRemove}>
              <Ionicons name="close" size={14} color="#FFFFFF" />
            </View>
          </Pressable>
        ))}
      </View>
      <View style={styles.photoActions}>
        <Button label="Cámara" variant="ghost" disabled={saving || photos.length >= PHOTOS_MAX} onPress={() => void pickPhoto('camera')} />
        <Button label="Galería" variant="ghost" disabled={saving || photos.length >= PHOTOS_MAX} onPress={() => void pickPhoto('gallery')} />
      </View>
      {issue ? <Notice tone="error">{issue}</Notice> : null}
      {ok ? <Notice tone="ok">{ok}</Notice> : null}
      {draftIssue && !issue && (!ok || title) ? <Body muted>{draftIssue}</Body> : null}
      <Button label="Crear publicación" busy={saving} disabled={Boolean(draftIssue)} onPress={() => void saveNew()} />
    </Card>
  )
}

function ChoiceRow({ options, value, onChange }: { options: (readonly [string, string])[] | [string, string][]; value: string; onChange: (value: string) => void }) {
  const { colors } = useTheme()
  return (
    <View style={styles.tabs}>
      {options.map(([id, label]) => (
        <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: id === value }} hitSlop={4} onPress={() => onChange(id)} style={[styles.tab, { backgroundColor: id === value ? colors.accentBg : colors.bgSubtle }]}>
          <Text style={[type.caption, { color: id === value ? colors.accentFg : colors.textPrimary }]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tab: { borderRadius: radius.pill, justifyContent: 'center', minHeight: 36, paddingHorizontal: space.md },
  hit: { gap: 2, justifyContent: 'center', minHeight: 44, paddingVertical: 6 },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  photo: { borderRadius: radius.card, height: 72, width: 56 },
  photoRemove: { alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: radius.pill, height: 22, justifyContent: 'center', position: 'absolute', right: 3, top: 3, width: 22 },
  photoActions: { flexDirection: 'row', gap: space.sm },
})
