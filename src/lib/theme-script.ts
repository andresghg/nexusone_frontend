export const THEME_KEY = 'nexus.theme'

/**
 * Script que corre en el <head> ANTES del primer pintado y deja puesta la clase `dark` del <html>, para que quien
 * usa modo oscuro no vea un destello de tema claro mientras carga React. Replica la regla de `useTheme`:
 * manda la preferencia guardada ('light' | 'dark') y, si no hay una válida, el tema del sistema.
 * Va como texto plano y no depende de nada: tiene que ser seguro de ejecutar solo y sin lanzar nunca.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=window.localStorage.getItem(${JSON.stringify(THEME_KEY)});var d=t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}})()`
