import type { NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/proxy'

export async function proxy(request: NextRequest) {
  return updateSession(request)
}

// Solo las rutas que usan sesión. La landing (/) y la API de pagos quedan fuera:
// así la landing puede ser estática y el aviso firmado del proveedor no pasa por Auth.
export const config = {
  matcher: ['/dashboard/:path*', '/nueva-empresa/:path*', '/auth/:path*', '/invitacion/:path*', '/pago/:path*'],
}
