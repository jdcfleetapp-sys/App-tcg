/** Con `false` la compra solo la ven administradores. `billing-checkout` lo exige también con claves de prueba. */
export const PRO_PUBLIC = import.meta.env?.VITE_PRO_PUBLIC === 'true'
