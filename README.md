# JANSTEST Oposiciones SAS — Web

Aplicación web completa de JANSTEST, publicada en GitHub Pages:
https://tes-ja-navarro.github.io/JANSTEST-Web/

Una sola cuenta para las seis categorías del SAS (Administrativo/a,
Auxiliar Administrativo/a, Celador/a, Celador/a-Conductor/a, Enfermería y TCAE),
integradas dentro de la misma aplicación: banco de práctica de 40 preguntas por tema
con justificación, exámenes oficiales anteriores con anuladas y reservas, preguntas
oficiales vigentes, más repetidas con refuerzo, simulacro oficial cronometrado,
simulacro diario, banco de errores e historial por categoría.

**Cuentas en la nube (Supabase):** registro con correo, historial y banco de
errores por categoría sincronizados entre web, iPhone y app Android, con RLS
(cada usuario solo ve lo suyo) y panel de administración para el administrador
(el primer registro). Sin conexión se estudia con la caché local y se sincroniza
al volver la red. El historial local de la versión anterior se puede importar
desde «Mi cuenta». Esquema y políticas en `supabase.sql` (ejecutar una vez en el
SQL Editor del proyecto Supabase). El registro pide el correo dos veces para
confirmarlo, y la recuperación de contraseña es automática por correo
(`resetPasswordForEmail` con vuelta a https://tes-ja-navarro.github.io/JANSTEST-Web/,
URL que debe estar permitida en Supabase > Authentication > URL Configuration):
al abrir el enlace se muestra la pantalla para elegir la nueva contraseña.

En el navegador Android muestra el botón de descarga de la APK oficial:
https://github.com/TES-JA-NAVARRO/JANSTEST/releases/latest
Dentro de la APK (se detecta por el user agent `JANSTEST-Android/x.y.z`) ese
botón no aparece: en su lugar hay «Buscar actualizaciones», y al abrir la app
se comprueba automáticamente si hay versión nueva, con aviso y descarga.

Los datos de cada categoría se cargan bajo demanda desde `data/<categoría>.json`
y quedan en caché para estudiar sin conexión tras la primera visita a la categoría.

Visitas: https://hits.sh/tes-ja-navarro.github.io/JANSTEST-Web/

Desarrollo conjunto de TES JA NAVARRO SABORIDO & MUSE.

© 2026 TES JA NAVARRO SABORIDO. Uso personal gratuito; uso comercial o
redistribución solo con autorización previa del autor. Ver LICENSE.


## Aviso legal

JANSTEST es una herramienta privada y no oficial, sin afiliación con el SAS ni la Junta de Andalucía. El descargo de responsabilidad, las condiciones de uso y la privacidad están en `legal.html` y se enlazan desde la aplicación; el registro exige aceptarlos. Contacto para privacidad y protección de datos: pkbuscador@gmail.com.

Fuente secundaria de temario consultada (sin copiar contenido): https://gratis.oposas.com/ — las preguntas se contrastan con BOJA y normativa vigente.
