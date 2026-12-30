# JANSTEST Oposiciones SAS — Web

Aplicación web completa de JANSTEST, publicada en GitHub Pages:
https://tes-ja-navarro.github.io/JANSTEST-Web/

Una sola cuenta para las seis categorías del SAS (Administrativo/a,
Auxiliar Administrativo/a, Celador/a, Celador/a-Conductor/a, Enfermería y TCAE),
integradas dentro de la misma aplicación: banco de práctica de 30 preguntas por tema
con justificación, exámenes oficiales anteriores con anuladas y reservas, preguntas
oficiales vigentes, más repetidas con refuerzo, simulacro oficial cronometrado,
simulacro diario, banco de errores e historial por categoría.

**Cuentas locales, sin servidor:** la cuenta, el historial y el banco de errores se
guardan solo en el navegador de cada dispositivo (localStorage). No se sincronizan
entre dispositivos ni con la app Android. El primer registro de cada dispositivo es
el administrador local (listar, desactivar, eliminar y restablecer contraseñas de los
usuarios de ese dispositivo). Hay copia de seguridad exportable desde «Mi cuenta».

En Android muestra el botón de descarga de la APK oficial:
https://github.com/TES-JA-NAVARRO/JANSTEST/releases/latest

Los datos de cada categoría se cargan bajo demanda desde `data/<categoría>.json`
y quedan en caché para estudiar sin conexión tras la primera visita a la categoría.

Visitas: https://hits.sh/tes-ja-navarro.github.io/JANSTEST-Web/

Desarrollo conjunto de TES JA NAVARRO SABORIDO & MUSE.

© 2026 TES JA NAVARRO SABORIDO. Uso personal gratuito; uso comercial o
redistribución solo con autorización previa del autor. Ver LICENSE.
