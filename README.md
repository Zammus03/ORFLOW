# OrFlow

Aplicación para coordinar el trabajo de la clínica: gerencia registra pacientes
y los reparte, cada médico ve sus casos, y cada servicio lleva por separado si
fue **solicitado**, **autorizado** por el propietario y **realizado**.

> "Automatizamos procesos, no decisiones."

## Qué hace esta primera versión

- Inicio de sesión con correo y contraseña.
- La **primera cuenta** que se crea queda como administrador. Después, el
  administrador da de alta al equipo en **Usuarios** (nombre, correo, rol y
  contraseña temporal). Cada persona cambia su contraseña la primera vez que
  entra. Si alguien la olvida, el administrador le genera una nueva.
- Registro de propietario, mascota (edad en años/meses, aproximada, microchip
  sí/no/no se sabe) y caso con folio automático. Se puede reutilizar un
  propietario y una mascota ya registrados para no duplicar expedientes.
- Asignar y reasignar el caso a un médico.
- Panel del médico: solo ve sus casos, con filtros y búsqueda.
- Servicios por caso con autorización del propietario independiente de la
  realización. Gerencia anota cómo respondió el propietario (llamada,
  WhatsApp, firma).
- Turno de día o de noche en cada caso y en cada persona del equipo.
- Anamnesis estructurada y examen físico que llena el médico, notas de
  evolución, y videos o fotos de lo que encontró.
- Reporte clínico del caso para imprimir o guardar en PDF. El médico lo envía
  a revisión y gerencia lo aprueba antes de compartirlo; aprobado queda fijo.
- Historial de quién cambió qué y cuándo.
- Los casos se cierran o archivan, no se borran.

### Flujo del médico (dic 2026)

- Cada caso tiene código `OV_2026_0001` (se reinicia cada año) y se busca
  escribiendo solo el número: `1` o `0001`.
- Paciente con sexo, peso, prioridad y estado: pendiente, en tratamiento,
  hospitalizado o listo. "Necesita estudios" y "requiere autorización" salen
  solos de lo que esté pendiente.
- Información de San Diego visible al abrir el caso: motivo, anamnesis,
  comentarios del médico de San Diego e información recibida.
- Botones directos en la pantalla del paciente: iniciar tratamiento, subir
  reporte, comentario, receta, solicitar estudio, especialista/externo,
  hospitalizar, marcar listo.
- Estudios (laboratorio, rayos X, ultrasonido, MRI, externos, especializados)
  y servicios externos/interconsultas (especialistas, estudios fuera,
  cremación…), cada uno con estado, resultado, comentarios y archivos.
- Recetas con dosis, frecuencia, duración y vía.
- Reportes por tipo (diagnóstico, evolución, hospitalización, resultado de
  estudio, procedimiento, seguimiento, general) con texto, video, fotos y
  PDF. El manager los aprueba o los devuelve; aprobados quedan fijos.
- Bandeja: reportes por revisar, autorizaciones, estudios, pendientes, en
  tratamiento, hospitalizados y listos. El médico ve la misma bandeja con
  sus casos.

## Quién puede hacer qué

Las reglas viven en `convex/lib/access.ts` y se validan en el servidor, no
solo escondiendo botones.

| Acción | Admin | Gerente | Médico | Asistente |
|---|:-:|:-:|:-:|:-:|
| Ver todos los casos | ✓ | ✓ | solo los suyos | ✓ |
| Registrar propietarios, mascotas y casos | ✓ | ✓ | | ✓ |
| Asignar médico | ✓ | ✓ | | |
| Agregar / solicitar servicios | ✓ | ✓ | ✓ (queda pendiente) | |
| Registrar autorización del propietario | ✓ | ✓ | | |
| Marcar servicio realizado | ✓ | | ✓ (si está autorizado) | |
| Agregar notas de evolución | ✓ | ✓ | ✓ | ✓ |
| Iniciar tratamiento, hospitalizar, marcar listo, prioridad | ✓ | ✓ | ✓ (sus casos) | |
| Solicitar estudios e interconsultas, registrar resultados | ✓ | ✓ | ✓ (sus casos) | ✓ |
| Recetas y reportes | ✓ | | ✓ (sus casos) | |
| Editar información de San Diego y datos del paciente | ✓ | ✓ | | ✓ |
| Llenar anamnesis y examen físico, subir videos | ✓ | | ✓ (sus casos) | |
| Aprobar, devolver o reabrir el reporte | ✓ | ✓ | | |
| Cerrar o archivar casos | ✓ | ✓ | | |
| Dar de alta usuarios, roles y contraseñas | ✓ | | | |

## Cómo correrla en tu computadora

Necesitas [Node.js 22](https://nodejs.org) y [Git](https://git-scm.com).

```sh
git clone https://github.com/Zammus03/orflow.git
cd orflow
npm install
npx convex dev          # te pide entrar a Convex (gratis) y crear el proyecto
```

Deja esa terminal abierta. En otra terminal, la primera vez nada más:

```sh
npx @convex-dev/auth    # genera las llaves del inicio de sesión
```

Y para ver la app:

```sh
npm run dev             # abre http://localhost:5173
```

Crea tu cuenta: como es la primera, queda como administrador.

## Comandos

- `npm test`: pruebas de las reglas de permisos.
- `npm run typecheck`: revisa los tipos del servidor y de la app.
- `npm run build`: genera la versión para publicar.

## Tecnología

React + Vite en la interfaz, [Convex](https://convex.dev) como base de datos y
servidor, y Convex Auth para el inicio de sesión.
