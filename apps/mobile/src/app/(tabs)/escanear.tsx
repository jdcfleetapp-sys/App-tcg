import { FREE_DAILY_SCANS, PRO_DAILY_SCANS } from '@kardexia/shared/account/proAccess'
import { MAX_PENDING_PAGES } from '@kardexia/shared/scanner/shutter'
import type { ScanMode } from '@kardexia/shared/scanner/scanMode'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as ImagePicker from 'expo-image-picker'
import { useIsFocused, useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { usePlan } from '../../account/usePlan'
import { useProPaywall } from '../../account/proPaywall'
import { useAuth } from '../../auth/AuthProvider'
import { SignInPrompt } from '../../components/SignInPrompt'
import { Body, Button, Card, ConfirmDialog, Notice, Screen, Title } from '../../components/ui'
import { usePortfolioMoney } from '../../prefs/preferences'
import { supabaseConfigError } from '../../lib/supabase'
import { prepareCard, preparePage } from '../../scanner/imagePrep'
import { IconButton, ProgressPill, Segmented } from '../../scanner/parts'
import { pendingPill } from '../../scanner/pendingScans'
import { remainingText } from '../../scanner/scanQuota'
import { chooseMode, quotaBlocked, readCardPhoto, readPagePhoto, setNotice, usedMode, useScanSession } from '../../scanner/scanSession'
import { fonts, radius, space, type } from '../../theme/tokens'
import { useTheme } from '../../theme/useTheme'

const CARD_RATIO = 2.5 / 3.5
/** Una hoja de 9 bolsillos es casi cuadrada; el marco solo orienta. */
const PAGE_RATIO = 3 / 4

export default function ScanScreen() {
  const { session } = useAuth()
  if (supabaseConfigError) {
    return (
      <Screen>
        <Title>Escanear</Title>
        <Notice tone="error">{supabaseConfigError}</Notice>
      </Screen>
    )
  }
  if (!session) {
    return (
      <Screen>
        <Title lead="Escanea cartas sueltas o páginas completas y agrégalas a tu carpeta.">Escanear</Title>
        <SignInPrompt lead="Inicia sesión para escanear: las lecturas del día van con tu cuenta." />
      </Screen>
    )
  }
  return <Scanner />
}

function Scanner() {
  const router = useRouter()
  const focused = useIsFocused()
  const { colors } = useTheme()
  const plan = usePlan()
  const paywall = useProPaywall()
  const scan = useScanSession()
  const cameraRef = useRef<CameraView>(null)
  const [permission, requestPermission] = useCameraPermissions()
  const [cameraReady, setCameraReady] = useState(false)
  const [torch, setTorch] = useState(false)
  const [picking, setPicking] = useState(false)
  const [quotaOpen, setQuotaOpen] = useState(false)
  const money = usePortfolioMoney()

  const mode = usedMode(plan)
  const page = mode === 'page'
  const pagesFull = page && scan.jobs.pages >= MAX_PENDING_PAGES
  const quotaOut = quotaBlocked()
  const shutterLocked = !cameraReady || scan.shutterBusy || pagesFull || quotaOut
  const pill = pendingPill(scan.jobs, scan.items, money)
  const hasBatch = scan.items.length > 0 || scan.jobs.pending > 0
  const locked = plan.ready && !plan.pro
  const dailyLimit = plan.pro ? PRO_DAILY_SCANS : FREE_DAILY_SCANS

  function warnQuota() {
    setQuotaOpen(true)
  }

  function closeQuota(openPaywall: boolean) {
    setQuotaOpen(false)
    // En iOS otro modal no abre mientras este se cierra.
    if (openPaywall) setTimeout(paywall.open, Platform.OS === 'ios' ? 350 : 0)
  }

  function read(uri: string) {
    if (quotaBlocked()) {
      warnQuota()
      return
    }
    setNotice('')
    if (page) void readPagePhoto(() => preparePage(uri))
    else void readCardPhoto(() => prepareCard(uri))
  }

  function shoot() {
    const camera = cameraRef.current
    if (quotaBlocked()) {
      warnQuota()
      return
    }
    if (!camera || shutterLocked) return
    setNotice('')
    if (page) void readPagePhoto(async () => preparePage(await takePhoto(camera)))
    else void readCardPhoto(async () => prepareCard(await takePhoto(camera)))
  }

  async function pickFromGallery() {
    if (picking) return
    if (quotaBlocked()) {
      warnQuota()
      return
    }
    if (pagesFull) {
      setNotice('Espera a que termine una de las hojas que se están analizando.')
      return
    }
    setPicking(true)
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsEditing: false })
      const asset = result.canceled ? null : result.assets[0]
      setPicking(false)
      if (asset?.uri) read(asset.uri)
    } catch {
      setNotice('No pude abrir Galería. Revisa el permiso de fotos en Ajustes.')
    } finally {
      setPicking(false)
    }
  }

  function changeMode(next: ScanMode) {
    if (next === 'page' && plan.ready && !plan.pro) {
      paywall.open()
      return
    }
    if (chooseMode(next, plan) && next === 'page') setTorch(false)
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: '#000000' }]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={[type.title, { color: '#FFFFFF' }]}>
            Escanear
          </Text>
          {permission?.granted ? (
            <IconButton icon={torch ? 'flash' : 'flash-off'} label={torch ? 'Apagar flash' : 'Encender flash'} active={torch} onPress={() => setTorch((on) => !on)} />
          ) : null}
        </View>
        <Segmented
          options={[
            { value: 'card', label: '1 carta' },
            { value: 'page', label: 'Página', locked },
          ]}
          value={mode}
          onChange={changeMode}
        />
        <Text style={[type.caption, styles.quota]}>{remainingText(scan.remaining, scan.unlimited, dailyLimit)}</Text>
        {scan.notice ? (
          <Pressable accessibilityRole="alert" onPress={() => setNotice('')} style={[styles.notice, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
            <Text style={[type.label, { color: colors.textPrimary, flex: 1 }]}>{scan.notice}</Text>
            <Text style={[type.caption, { color: colors.textSecondary }]}>Cerrar</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.viewport}>
        {permission?.granted ? (
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="back"
            active={focused}
            enableTorch={torch && focused}
            animateShutter={false}
            onCameraReady={() => setCameraReady(true)}
            onMountError={() => setNotice('No pude abrir la cámara. Cierra otras apps que la usen o usa Galería.')}
          />
        ) : (
          <PermissionPanel
            loading={permission == null}
            canAsk={permission?.canAskAgain !== false}
            onAsk={() => void requestPermission().catch(() => undefined)}
            onSettings={() => void Linking.openSettings().catch(() => setNotice('No pude abrir Ajustes. Ábrelos desde el teléfono y activa la cámara para Kardexia.'))}
          />
        )}
        {permission?.granted ? (
          <>
            <View pointerEvents="none" style={styles.guideWrap}>
              <View style={[styles.guide, { aspectRatio: page ? PAGE_RATIO : CARD_RATIO, width: page ? '94%' : '88%' }]} />
              <Text style={[type.caption, styles.guideText]}>
                {page ? 'Llena el marco con la página y evita los reflejos.' : 'Pon la carta dentro del marco, de frente y con luz.'}
              </Text>
            </View>

          </>
        ) : null}
      </View>

      <View style={styles.bottom}>
        <ProgressPill progress={pill.progress} batch={pill.batch} />
        <View style={styles.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel="Elegir foto de Galería" onPress={() => void pickFromGallery()} disabled={picking} style={[styles.side, quotaOut ? { opacity: 0.45 } : null]}>
            {picking ? <ActivityIndicator color="#FFFFFF" /> : <Text style={[type.label, { color: '#FFFFFF' }]}>Galería</Text>}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={page ? 'Tomar foto de la página' : 'Tomar foto de la carta'}
            accessibilityState={{ disabled: shutterLocked, busy: scan.shutterBusy }}
            disabled={!quotaOut && shutterLocked}
            onPress={shoot}
            style={({ pressed }) => [styles.shutter, { opacity: shutterLocked ? 0.45 : pressed ? 0.8 : 1 }]}
          >
            {scan.shutterBusy ? <ActivityIndicator color="#000000" /> : <View style={styles.shutterCore} />}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Siguiente: revisar lote"
            accessibilityState={{ disabled: !hasBatch, busy: pill.busy }}
            disabled={!hasBatch}
            onPress={() => router.push('/revisar')}
            style={[styles.side, styles.next, { backgroundColor: hasBatch ? colors.accentBg : 'rgba(255,255,255,0.12)' }]}
          >
            {pill.busy ? (
              <View style={styles.spinnerWrap}>
                <ActivityIndicator size="small" color={hasBatch ? colors.accentFg : '#FFFFFF'} />
              </View>
            ) : null}
            <Text style={[styles.nextText, { color: hasBatch ? colors.accentFg : 'rgba(255,255,255,0.6)' }]} numberOfLines={1}>
              SIGUIENTE →
            </Text>
          </Pressable>
        </View>
      </View>
      {quotaOpen ? (
        <ConfirmDialog
          title="Sin lecturas hoy"
          message={plan.pro ? 'Se renuevan a las 00:00 (CDMX).' : `Se renuevan a las 00:00 (CDMX). Con PRO tienes ${PRO_DAILY_SCANS} lecturas al día.`}
          confirmLabel={plan.pro ? 'Entendido' : 'Ver plan PRO'}
          cancelLabel="Cerrar"
          onConfirm={() => closeQuota(!plan.pro)}
          onCancel={() => closeQuota(false)}
        />
      ) : null}
    </SafeAreaView>
  )
}

async function takePhoto(camera: CameraView): Promise<string> {
  const photo = await camera.takePictureAsync({ quality: 0.92 })
  if (!photo?.uri) throw new Error('La cámara no entregó la foto. Inténtalo otra vez.')
  return photo.uri
}

function PermissionPanel({ loading, canAsk, onAsk, onSettings }: { loading: boolean; canAsk: boolean; onAsk: () => void; onSettings: () => void }) {
  return (
    <View style={styles.permission}>
      {loading ? (
        <ActivityIndicator color="#FFFFFF" />
      ) : (
        <Card>
          <Body>{canAsk ? 'Kardexia necesita la cámara para fotografiar tus cartas.' : 'El permiso de cámara está apagado para Kardexia.'}</Body>
          <Body muted>{canAsk ? 'También puedes elegir una foto desde Galería.' : 'Actívalo en Ajustes o elige una foto desde Galería.'}</Body>
          {canAsk ? <Button label="Permitir cámara" onPress={onAsk} /> : <Button label="Abrir ajustes" onPress={onSettings} />}
        </Card>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.sm, paddingTop: space.sm },
  titleRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 48 },
  quota: { color: 'rgba(255,255,255,0.72)', textAlign: 'center' },
  viewport: { flex: 1, overflow: 'hidden' },
  guideWrap: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0, alignItems: 'center', gap: space.sm, justifyContent: 'center' },
  guide: { borderColor: 'rgba(255,255,255,0.9)', borderRadius: radius.card, borderWidth: 2, maxHeight: '86%' },
  // Cápsula oscura: el texto se lee sobre cualquier fondo de la cámara, claro u oscuro.
  guideText: {
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: radius.pill,
    color: '#FFFFFF',
    overflow: 'hidden',
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    textAlign: 'center',
  },
  permission: { flex: 1, justifyContent: 'center', padding: space.lg },
  bottom: { gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md, paddingTop: space.sm },
  notice: { alignItems: 'center', borderRadius: radius.card, borderWidth: 1, flexDirection: 'row', gap: space.md, padding: space.md },
  controls: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  side: { alignItems: 'center', justifyContent: 'center', minHeight: 48, minWidth: 96 },
  next: { alignItems: 'center', borderRadius: radius.pill, flexDirection: 'row', flexShrink: 0, gap: space.sm, overflow: 'visible', paddingLeft: space.lg, paddingRight: space.lg },
  spinnerWrap: { alignItems: 'center', flexShrink: 0, height: 22, justifyContent: 'center', width: 22 },
  nextText: { fontFamily: fonts.bold, fontSize: 13, letterSpacing: 0.4 },
  shutter: { alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 40, height: 76, justifyContent: 'center', width: 76 },
  shutterCore: { borderColor: '#000000', borderRadius: 32, borderWidth: 3, height: 64, width: 64 },
})
