// La raíz del repo no es un workspace de npm: Vercel instala solo la web. Metro lee `packages/shared` como código
// fuente y resuelve cualquier dependencia desde `apps/mobile/node_modules`, nunca desde la raíz (otra versión de React).
const path = require('node:path')
const { getDefaultConfig } = require('expo/metro-config')

const projectRoot = __dirname
const sharedRoot = path.resolve(projectRoot, '../../packages/shared')

const config = getDefaultConfig(projectRoot)

config.watchFolders = [...(config.watchFolders ?? []), sharedRoot]
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, 'node_modules')]
config.resolver.extraNodeModules = { ...config.resolver.extraNodeModules, '@kardexia/shared': sharedRoot }

module.exports = config
