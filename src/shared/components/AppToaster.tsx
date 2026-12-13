'use client'

import { Toaster } from 'react-hot-toast'

/** Los avisos emergentes (toast). Se monta solo en los layouts que los usan, no en la landing pública. */
export function AppToaster() {
  return <Toaster position="top-right" />
}
