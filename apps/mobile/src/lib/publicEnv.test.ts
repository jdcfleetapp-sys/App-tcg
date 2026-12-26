import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  SUPABASE_URL_ERROR,
  normalizePublicEnvValue,
  normalizeSupabaseUrl,
  supabaseConfigErrorFrom,
} from './publicEnv.ts'

const VALID_URL = 'https://abcdefghijklmnop.supabase.co'
const VALID_KEY = 'sb_publishable_test_key'

describe('normalizar URL de Supabase', () => {
  it('acepta una URL limpia', () => {
    assert.equal(normalizeSupabaseUrl(VALID_URL), VALID_URL)
    assert.equal(supabaseConfigErrorFrom(VALID_URL, VALID_KEY), null)
  })

  it('quita la diagonal final y deja pasar la URL', () => {
    assert.equal(normalizeSupabaseUrl(`${VALID_URL}/`), VALID_URL)
    assert.equal(normalizeSupabaseUrl(`${VALID_URL}///`), VALID_URL)
    assert.equal(supabaseConfigErrorFrom(`${VALID_URL}/`, VALID_KEY), null)
    assert.equal(supabaseConfigErrorFrom(`${VALID_URL}///`, VALID_KEY), null)
  })

  it('quita espacios y comillas envolventes y deja pasar la URL', () => {
    assert.equal(normalizeSupabaseUrl(`  "${VALID_URL}/"  `), VALID_URL)
    assert.equal(normalizeSupabaseUrl(`  '${VALID_URL}'  `), VALID_URL)
    assert.equal(supabaseConfigErrorFrom(`  "${VALID_URL}/"  `, `  "${VALID_KEY}"  `), null)
    assert.equal(normalizePublicEnvValue(`  '${VALID_KEY}'  `), VALID_KEY)
  })

  it('rechaza /rest/v1 y el dashboard con el mensaje esperado', () => {
    assert.equal(supabaseConfigErrorFrom(`${VALID_URL}/rest/v1`, VALID_KEY), SUPABASE_URL_ERROR)
    assert.equal(supabaseConfigErrorFrom(`${VALID_URL}/rest/v1/`, VALID_KEY), SUPABASE_URL_ERROR)
    assert.equal(
      supabaseConfigErrorFrom('https://supabase.com/dashboard/project/abcdefghijklmnop', VALID_KEY),
      SUPABASE_URL_ERROR,
    )
    assert.equal(SUPABASE_URL_ERROR.includes(VALID_URL), false)
  })
})
