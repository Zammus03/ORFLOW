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
- Comentarios en el caso e historial de quién cambió qué y cuándo.
- Los casos se cierran o archivan, no se borran.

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
| Comentar | ✓ | ✓ | ✓ | ✓ |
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
