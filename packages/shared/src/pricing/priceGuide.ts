import { CONDITIONS } from '../catalog/conditions.ts'
import { CONDITION_MULTIPLIER, LATAM_CEILING } from './priceEngine.ts'
import { percentText, PRICE_LEVEL_LABEL } from './priceLevels.ts'

/** Cómo sale cada número de `Referencia de precios`. Debe decir lo mismo que `priceEngine`. */
export const PRICE_GUIDE = {
  title: 'Cómo calculamos los precios',
  sources: [
    { title: 'Inglés (EN) y japonés (JP)', text: 'Precio de mercado de TCGplayer, convertido a pesos con el tipo de cambio del día.' },
    {
      title: 'Español (ES-LATAM)',
      text:
        `Combina ${percentText(0.6)} Cardmarket (Europa) y ${percentText(0.4)} TCGplayer (EE. UU.), con un máximo del ` +
        `${percentText(LATAM_CEILING)} del precio en inglés. Si solo hay datos de EE. UU., estimamos el ${percentText(0.85)} del ` +
        `precio en inglés, o el ${percentText(0.8)} en comunes e infrecuentes.`,
    },
  ],
  conditionTitle: 'Condición',
  conditions: CONDITIONS.map((condition) => ({ condition, share: percentText(CONDITION_MULTIPLIER[condition]) })),
  levelsTitle: 'Niveles',
  levels: [
    { name: PRICE_LEVEL_LABEL.mercado, text: 'Referencia base y cambio parejo, 1 a 1.' },
    { name: PRICE_LEVEL_LABEL.trato, text: 'Lo habitual al negociar directo o pagar en efectivo.' },
    { name: PRICE_LEVEL_LABEL.tienda, text: 'A cuánto vende una tienda esa carta en vitrina.' },
    { name: PRICE_LEVEL_LABEL.venta, text: 'Lo que te paga una tienda al comprarte la carta.' },
    { name: PRICE_LEVEL_LABEL.liquidacion, text: 'Precio de lote o liquidación rápida.' },
  ],
  graded: {
    title: 'Gradeadas',
    text: 'Mostramos la mediana de ventas recientes en eBay solo como referencia. En tus carpetas puedes registrar tu propio valor estimado.',
  },
  footer: 'Son precios de referencia para negociar con piso parejo, no un precio único obligatorio.',
} as const
