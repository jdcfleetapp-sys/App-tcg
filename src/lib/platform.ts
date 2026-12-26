import { configurePlatform } from '@kardexia/shared/platform/platform'
import { webJapaneseLogo } from '../data/localLogoFiles'
import { supabase } from './supabase'

// Lo importan los módulos de `src` que llegan a Supabase, antes que el código compartido.
configurePlatform({ supabase: () => supabase, japaneseLogo: webJapaneseLogo })
