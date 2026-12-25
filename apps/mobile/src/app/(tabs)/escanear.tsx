import { normalizeCardName, readStamp } from '@kardexia/shared'
import { Body, Card, Screen, Title } from '../../components/ui'

export default function ScanScreen() {
  return (
    <Screen>
      <Title lead="Escanea cartas sueltas o páginas completas y agrégalas a tu carpeta.">Escanear</Title>
      <Card>
        <Body>La cámara llega en la siguiente fase. El emparejamiento ya es el mismo de la web.</Body>
        <Body muted>{`«Pikachu-ex δ» se compara como «${normalizeCardName('Pikachu-ex δ')}» · sello «30th C» → ${readStamp('30', '30th-c', 'high')}`}</Body>
      </Card>
    </Screen>
  )
}
