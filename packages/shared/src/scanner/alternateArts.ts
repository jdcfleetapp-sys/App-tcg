/**
 * Números de los Alternate Art de Sol y Luna y de Espada y Escudo, por expansión de TCGdex. TCGdex les pone la
 * misma rareza que a la Full Art o a la Rainbow de al lado (Lugia V 185 y 186 son `Ultra Rare`); la lista sale de
 * los nombres `(Alternate Full Art)` y `(Alternate Art Secret)` de TCGplayer. Desde 2023 basta la rareza.
 */
const ALTERNATE_ARTS: Record<string, readonly number[]> = {
  swsh12: [177, 181, 184, 186],
  swsh11: [177, 180, 184, 186],
  'swsh10.5': [72, 74],
  swsh10: [161, 163, 167, 172, 175, 177],
  swsh9: [154, 156, 162, 166],
  swsh8: [245, 251, 252, 255, 257, 266, 269, 270, 271],
  swsh7: [167, 175, 180, 182, 184, 186, 189, 192, 194, 196, 198, 205, 209, 212, 215, 218, 220],
  swsh6: [164, 166, 168, 170, 172, 174, 177, 179, 183, 185, 201, 203, 205],
  swsh5: [146, 151, 153, 155, 168, 170],
  sm12: [215, 221, 224, 226],
  sm11: [215, 218, 221, 226],
  sm10: [192, 201, 205],
  sm9: [161, 165, 170],
}

export function isAlternateArt(setId: string, localId: string): boolean {
  return /^\d+$/.test(localId) && ALTERNATE_ARTS[setId]?.includes(Number(localId)) === true
}
