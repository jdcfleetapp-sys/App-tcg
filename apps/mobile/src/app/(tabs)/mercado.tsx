import { matchesSearch } from '@kardexia/shared'
import { Body, Card, Screen, Title } from '../../components/ui'

export default function MarketScreen() {
  const found = matchesSearch('charizard psa 10', 'EN', ['Charizard ex', 'PSA 10'])
  return (
    <Screen>
      <Title lead="Compra y vende cartas con tiendas y coleccionistas de México.">Mercado</Title>
      <Card>
        <Body>Las publicaciones y tiendas llegan en la siguiente fase.</Body>
        <Body muted>{`Filtro compartido: «charizard psa 10» ${found ? 'encuentra' : 'no encuentra'} «Charizard ex · PSA 10».`}</Body>
      </Card>
    </Screen>
  )
}
