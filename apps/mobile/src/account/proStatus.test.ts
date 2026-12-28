import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ADMIN_PRO_DETAIL, proManageKind, proTabButton, proTabDetail, proTabTitle, storeSubscriptionsUrl } from './proStatus.ts'

describe('estado Admin en Perfil PRO', () => {
  it('Admin ve lecturas ilimitadas y no el tope de 50', () => {
    assert.equal(proTabTitle(true, false), 'Cuenta de administrador')
    assert.equal(proTabDetail(true, false), ADMIN_PRO_DETAIL)
    assert.match(proTabDetail(true, true), /Lecturas ilimitadas/)
    assert.doesNotMatch(proTabDetail(true, false), /50 lecturas/)
    assert.equal(proTabButton(true, true), 'Ver acceso de administrador')
    assert.equal(proManageKind(true, true), 'admin')
  })

  it('PRO de tienda abre la gestión y Free abre el paywall', () => {
    assert.equal(proManageKind(false, true), 'store')
    assert.equal(proManageKind(false, false), 'paywall')
    assert.equal(proTabButton(false, true), 'Administrar PRO')
    assert.match(proTabDetail(false, false), /50 lecturas diarias/)
    // PRO tiene el tope de `PRO_DAILY_SCANS`: no se prometen lecturas ilimitadas.
    assert.match(proTabDetail(false, true), /50 lecturas diarias/)
    assert.doesNotMatch(proTabDetail(false, true), /lecturas ilimitadas/i)
    assert.equal(storeSubscriptionsUrl('android'), 'https://play.google.com/store/account/subscriptions?package=app.kardexia.mobile')
    assert.equal(storeSubscriptionsUrl('ios'), 'https://apps.apple.com/account/subscriptions')
  })
})
