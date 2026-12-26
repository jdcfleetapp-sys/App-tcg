/** Expo Go no registra `kardexia://`: el retorno tiene que ser `exp://…/--/auth-callback`. */
export function isExpoGoRuntime(executionEnvironment: string, appOwnership: string | null | undefined): boolean {
  // StoreClient también lo reporta un Dev Build con expo-dev-client: ahí el esquema sí es `kardexia`.
  return executionEnvironment === 'storeClient' && appOwnership === 'expo'
}

/**
 * URI de retorno de Google.
 * Expo Go: la URL `exp://` que arma `Linking.createURL`.
 * Dev Build o APK: `kardexia://auth-callback`.
 */
export function googleRedirectTo(options: { expoGo: boolean; expoGoUrl: string }): string {
  if (options.expoGo) return options.expoGoUrl
  return 'kardexia://auth-callback'
}

export function isAuthCallbackUrl(url: string): boolean {
  return /(?:^|[/:])auth-callback(?:[/?#]|$)/i.test(url)
}
