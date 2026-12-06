# Configuración de Meta55 V4.1

## Google Calendar e iPhone

1. Habilita Google Calendar API en Google Cloud. Configura la pantalla de consentimiento y agrega tu cuenta como usuario de prueba si el proyecto está en modo de pruebas.
2. Crea un cliente OAuth de tipo «Aplicación web». Registra el origen JavaScript `https://cpikets.github.io`. Para desarrollo registra también el origen local exacto que muestra Vite.
3. En GitHub, guarda el identificador público del cliente en la variable de Actions `VITE_GOOGLE_CALENDAR_CLIENT_ID`. Para desarrollo puedes definirla en `.env.local`. Vite lee la variable durante la compilación. El único dato de configuración que requiere el navegador es el identificador público.
4. En la pestaña Calendario, conecta tu cuenta y confirma la creación de «Meta55 — Universidad». Autoriza el alcance `https://www.googleapis.com/auth/calendar.app.created`.
5. En el iPhone activa Calendarios para la misma cuenta de Google y selecciona «Meta55 — Universidad» en Calendario. Comprueba un evento de prueba antes de retirar una suscripción anterior. Los cambios se envían con Meta55 abierto y autorización vigente. «Desconectar» detiene el envío. Puedes revocar el permiso desde tu cuenta de Google.

## Horario y ayudantías

En Horario SIGA, «Descargar PNG» guarda la cuadrícula confirmada del período, incluso en el teléfono. Las salas y los topes se calculan sobre bloques individuales. En «Mis ayudantías como ayudante», abre «Editar horario» para elegir días y bloques, o «Eliminar» para quitar esa actividad después de confirmarlo.

## Elección de electivos

Abre la ficha del espacio genérico o su tarjeta en Horario SIGA. Selecciona una asignatura y un paralelo del campus, jornada y período. Las opciones se ordenan considerando topes, ventanas y días libres. Los cursos sin bloques publicados se identifican por separado. La elección se guarda localmente tras confirmar la autorización académica. La carga proyectada utiliza los créditos del espacio en tu malla.

La tabla inicial de las cuatro líneas del MIISc proviene del Anexo 3 del plan de estudios identificado en la especificación del 5 de diciembre de 2026. La oferta SIGA y la autorización individual se comprueban por separado. [Plan de estudios del MIISc](https://cdn.miiusm.cl/sites/2/20210903180734/Plan-de-Estudios-Magister-en-Ciencias-de-la-Ingenieria-Industrial-MIISc-USM.pdf)
