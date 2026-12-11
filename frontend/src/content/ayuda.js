/**
 * Contenido de OTTO, el robot asistente: preguntas frecuentes, sinónimos de la app y recorrido guiado.
 * Cada afirmación está tomada del código (botones, reglas, roles). Si cambia una regla, cámbiala aquí.
 * Sin imports a propósito: scripts/probar-otto.mjs lo carga con Node, sin Vite.
 */

// Ordenadas por uso: primero lo que hace un responsable cada mes, al final las dudas de concepto.
export const FAQS = [
  {
    q: '¿Cómo registro una auditoría como realizada?',
    keywords: 'registrar realizar cerrar cierro terminar completar hecha capturar marcar',
    a:
      'Abre la auditoría (desde Inicio, Mis auditorías o un cuadro del Programa anual) y usa el botón «✓ Registrar realizada».\n' +
      '• Captura la fecha en que se realizó y los hallazgos (pueden ser 0).\n' +
      '• Si la auditoría pide evidencia, primero sube al menos un archivo.\n' +
      '• Si requiere validación, queda «En validación» hasta que Calidad la revise.',
  },
  {
    q: '¿Cómo subo la evidencia?',
    keywords: 'evidencia archivo adjuntar subir reporte pdf foto pesa tamano maximo mb',
    a:
      'En la auditoría, en el bloque «Evidencia», arrastra los archivos o haz clic para elegirlos.\n' +
      '• Se aceptan PDF, imágenes (JPG, PNG), Excel, Word y correos de Outlook (.msg).\n' +
      '• Máximo 20 MB por archivo y 10 archivos por envío.',
  },
  {
    q: '¿Cómo cambio la fecha de una auditoría?',
    keywords: 'reprogramar mover posponer recorrer aplazar fecha nueva',
    a:
      'En la auditoría usa «Solicitar reprogramación»: elige la nueva fecha (dentro del mismo año) y escribe el motivo (mínimo 10 caracteres).\n' +
      'Calidad la aprueba o la rechaza y te llega el aviso por Teams. Si la fecha programada ya pasó, el cumplimiento se sigue evaluando contra la fecha original.',
  },
  {
    q: '¿Por qué mi auditoría dice «En validación»?',
    keywords: 'validacion validar validates aprobar aprueban revisar pendiente rechazada despues',
    a:
      'Porque la registraste y esa auditoría requiere que Calidad (un administrador) revise la evidencia.\n' +
      '• Si la valida, queda «Realizada» (o «Realizada fuera de tiempo» si se hizo después de la fecha).\n' +
      '• Si la rechaza, regresa a «Programada» con un comentario para que la corrijas.',
  },
  {
    q: '¿Qué significan los colores del Programa anual?',
    keywords: 'colores matriz leyenda verde rojo gris naranja amarillo simbolo cuadro',
    a:
      '• Gris (●): Programada.\n• Amarillo (…): En validación.\n• Verde (✓): Realizada.\n• Naranja (⏱): Realizada fuera de tiempo.\n' +
      '• Rojo (✕): No realizada.\n• Tachada (⊘): Cancelada.\n' +
      'Un borde rojo indica que está vencida y ↻ que fue reprogramada. Haz clic en un cuadro para abrir la auditoría.',
  },
  {
    q: '¿Qué avisos me llegan por Teams?',
    keywords: 'notificaciones recordatorio recuerdan aviso mensaje escala escalacion vence jefe correo',
    a:
      'Todos los avisos llegan por chat de Microsoft Teams (Workflows):\n' +
      '• Recordatorios 14, 7, 3 y 1 días antes, y el día que vence.\n' +
      '• Si se vence, un aviso diario; luego escala a tu jefe, a los supervisores y al gerente de planta.\n' +
      '• Avisos de validación, reprogramación y reasignación.\n' +
      'No se envía nada en fines de semana ni en días no laborables. La copia por correo se activa en Mi perfil.',
  },
  {
    q: '¿Cómo se calcula el cumplimiento?',
    keywords: 'cumplimiento indicador kpi porcentaje na exigibles calcular canceladas cuentan',
    a:
      'Cumplimiento a tiempo = auditorías realizadas a tiempo / auditorías exigibles (las que ya vencieron).\n' +
      '• El cumplimiento total también cuenta las «Realizadas fuera de tiempo».\n' +
      '• Muestra N/A (no 0 %) cuando todavía nada es exigible.\n' +
      '• Las canceladas no cuentan.',
  },
  {
    q: '¿Por qué no veo una pantalla o un botón?',
    keywords: 'permiso rol acceso consulta responsable gerente administrador aparece veo sale',
    a:
      'Lo que ves depende de tu rol:\n' +
      '• Consulta: Inicio, Programa anual y Catálogo.\n' +
      '• Responsable: Inicio, Mis auditorías y Programa anual; registra las auditorías donde es responsable o miembro del grupo.\n' +
      '• Gerente: lo del Responsable, más Catálogo y Reportes.\n' +
      '• Administrador: todo, incluida la Administración.\n' +
      'Al registrarte entras como Consulta; pide al administrador tu rol y tu grupo.',
  },
  {
    q: '¿Cómo exporto el programa a Excel o PDF?',
    keywords: 'exportar descargar excel pdf imprimir archivo formato',
    a:
      'En Programa anual o en Reportes usa los botones «Excel» o «PDF» (arriba a la derecha).\n' +
      '• El Excel tiene el mismo formato que el archivo del programa.\n' +
      '• El PDF sale en tamaño A3.\n' +
      'Solo los ven los gerentes y administradores.',
  },
  {
    q: 'Olvidé mi contraseña o quiero cambiarla',
    keywords: 'contrasena olvide cambiar password entrar codigo login bloquee bloqueado',
    a:
      '• Si la olvidaste: en la pantalla de inicio de sesión usa «¿Olvidaste tu contraseña?»; te llega un código por Teams.\n' +
      '• Para cambiarla: abre Mi perfil (tu nombre, arriba a la derecha) → «Cambiar contraseña». Mínimo 10 caracteres, con letras y números.\n' +
      'Cada inicio de sesión pide un código que llega por Teams.',
  },
];

// Solo vocabulario propio de la app; los sinónimos generales ya vienen en faq-bot.js. El primero cuenta.
export const SINONIMOS = [
  ['reprogramar', 'reprogramacion', 'posponer', 'aplazar', 'recorrer', 'mover', 'postergar', 'reschedule'],
  ['evidencia', 'evidencias', 'adjunto', 'anexo', 'soporte', 'evidence'],
  ['auditoria', 'auditorias', 'audit', 'audits'],
  ['realizada', 'realizar', 'hecha', 'completada', 'terminada', 'completar', 'terminar', 'done', 'complete'],
  ['cumplimiento', 'kpi', 'indicador', 'porcentaje', 'compliance'],
  ['programa', 'matriz', 'calendario', 'program'],
  ['vencida', 'atrasada', 'retrasada', 'overdue', 'tarde'],
  ['teams', 'chat', 'workflows'],
  ['rol', 'roles', 'permiso', 'permisos', 'acceso'],
];

/** Nombre visible de cada pantalla (para el registro de preguntas a OTTO). */
export const ROUTE_NAMES = {
  '/': 'Inicio',
  '/my-audits': 'Mis auditorías',
  '/program': 'Programa anual',
  '/occurrences/:id': 'Detalle de auditoría',
  '/audits': 'Catálogo',
  '/audits/:id': 'Detalle del catálogo',
  '/audits/new': 'Nueva auditoría',
  '/audits/:id/edit': 'Editar auditoría',
  '/validations': 'Validaciones',
  '/reports': 'Reportes',
  '/profile': 'Mi perfil',
  '/admin/users': 'Usuarios',
  '/admin/groups': 'Grupos',
  '/admin/groups/:id': 'Detalle de grupo',
  '/admin/calendar': 'Días no laborables',
  '/admin/import': 'Importar Excel',
  '/admin/notification-rules': 'Reglas de notificación',
  '/admin/notifications': 'Notificaciones enviadas',
  '/admin/changelog': 'Bitácora de cambios',
  '/admin/settings': 'Configuración',
  '/admin/otto-questions': 'Preguntas a OTTO',
};

/** Ruta sin ids, para el recorrido y el registro: /occurrences/65f… → /occurrences/:id. */
export function routeForOtto(pathname) {
  return (pathname || '/').replace(/\/[a-f\d]{24}(?=\/|$)/gi, '/:id').replace(/\/+$/, '') || '/';
}

const t = (nombre) => `[data-tour="${nombre}"]`;
const ADMIN = 'ADMIN';
const OWNER = 'OWNER';
const MANAGER = 'MANAGER';
const VIEWER = 'VIEWER';
const TODOS = [ADMIN, OWNER, MANAGER, VIEWER];

// roles: quién ve esa parte (igual que el menú y RequireRole). Páginas en el orden del menú.
const PASOS = [
  // Comunes (sin route): solo en el recorrido completo, al inicio.
  { roles: TODOS, target: t('menu'), title: 'Menú', keywords: 'navegar pantallas secciones', text: 'Desde aquí cambias de pantalla. Solo ves las opciones de tu rol.' },
  { roles: [ADMIN], target: t('menu-admin'), title: 'Administración', text: 'Usuarios, grupos, días no laborables, importación del Excel, reglas y bitácoras. Solo para administradores.' },
  { roles: TODOS, target: t('sesion'), title: 'Tu sesión', keywords: 'salir cerrar sesion perfil nombre', text: 'Tu nombre abre Mi perfil (datos, contraseña y copia por correo). El botón de la derecha cierra la sesión.' },

  // Inicio
  { roles: TODOS, route: '/', target: t('inicio'), title: 'Inicio', text: 'Tu resumen del día: lo que tienes pendiente y lo que se acerca.' },
  { roles: [ADMIN], route: '/', target: t('inicio-kpis'), title: 'Indicadores', keywords: 'kpi cumplimiento acumulado', text: 'Cumplimiento acumulado del año y del mes, vencidas y pendientes de aprobación.\n• Toca «Pendientes de aprobación» para ir a Validaciones.' },
  { roles: TODOS, route: '/', target: t('inicio-mis-vencidas'), title: 'Mis auditorías vencidas', text: 'Aparece solo si tienes auditorías con fecha pasada. Atiéndelas primero: si siguen abiertas, el aviso escala a tu jefe.' },
  { roles: [OWNER, MANAGER, VIEWER], route: '/', target: t('inicio-proximas'), title: 'Próximas (30 días)', text: 'Tus auditorías que vencen en los próximos 30 días. Haz clic en una fila para abrirla.' },
  { roles: [OWNER, MANAGER, VIEWER], route: '/', target: t('inicio-validacion'), title: 'En validación', text: 'Las que ya registraste y esperan que Calidad revise la evidencia.' },
  { roles: [MANAGER], route: '/', target: t('inicio-equipo'), title: 'Mi equipo', text: 'Las auditorías abiertas de las personas a tu cargo.' },
  { roles: [ADMIN], route: '/', target: t('inicio-vencidas-planta'), title: 'Vencidas en toda la planta', text: 'Todas las auditorías programadas con fecha pasada, de cualquier responsable.' },

  // Mis auditorías
  { roles: [OWNER, MANAGER, ADMIN], route: '/my-audits', target: t('mis'), title: 'Mis auditorías', text: 'Las auditorías donde eres responsable o miembro del grupo responsable.' },
  { roles: [OWNER, MANAGER, ADMIN], route: '/my-audits', target: t('mis-pestanas'), title: 'Pestañas', text: 'Filtra por Próximas, Vencidas, En validación, Realizadas y Cerradas. El número indica cuántas hay.' },
  { roles: [OWNER, MANAGER, ADMIN], route: '/my-audits', target: t('mis-tabla'), title: 'Lista', text: 'Haz clic en una fila para abrir la auditoría, subir evidencia y registrarla.' },

  // Programa anual
  { roles: TODOS, route: '/program', target: t('programa'), title: 'Programa anual', text: 'El calendario de todas las auditorías del año, como el Excel de siempre.' },
  { roles: [ADMIN, MANAGER], route: '/program', target: t('programa-acciones'), title: 'Exportar', keywords: 'excel pdf descargar', text: '«Excel» descarga el programa con el formato del archivo actual; «PDF» lo genera en tamaño A3.' },
  { roles: TODOS, route: '/program', target: t('programa-filtros'), title: 'Filtros', text: 'Elige el año y filtra por tipo, cliente o grupo responsable.' },
  { roles: TODOS, route: '/program', target: t('programa-matriz'), title: 'Matriz anual', keywords: 'colores leyenda cuadros', text: 'Cada cuadro es una fecha programada; el color indica su estado (ve la leyenda arriba).\n• Borde rojo: vencida. ↻: reprogramada.\n• Haz clic en un cuadro para abrir la auditoría.' },

  // Detalle de una auditoría (el recorrido completo abre la primera del Programa anual)
  { roles: TODOS, route: '/occurrences/:id', target: t('auditoria'), title: 'Detalle de la auditoría', text: 'Aquí se trabaja cada fecha programada: evidencia, registro, reprogramación e historial.' },
  { roles: TODOS, route: '/occurrences/:id', target: t('auditoria-acciones'), title: 'Acciones', keywords: 'registrar realizada reprogramar validar botones', text: 'Los botones dependen de tu rol y del estado:\n• «✓ Registrar realizada» y «Solicitar reprogramación» para el responsable.\n• «Validar», «Rechazar», «Reasignar» o «Cancelar» para Calidad.' },
  { roles: TODOS, route: '/occurrences/:id', target: t('auditoria-detalle'), title: 'Detalle', text: 'Norma, cliente, fecha programada y original, responsable y grupo; cuando se registra, también los hallazgos.' },
  { roles: TODOS, route: '/occurrences/:id', target: t('auditoria-evidencia'), title: 'Evidencia', keywords: 'subir archivo adjuntar', text: 'Sube aquí los archivos (PDF, imágenes, Excel, Word, .msg; máx. 20 MB). Si la auditoría pide evidencia, es obligatoria antes de registrarla.' },
  { roles: TODOS, route: '/occurrences/:id', target: t('auditoria-historial'), title: 'Historial', text: 'Todos los cambios de esta fecha: quién, cuándo y por qué.' },
  { roles: TODOS, route: '/occurrences/:id', target: t('auditoria-teams'), title: 'Notificaciones de Teams', text: 'Los avisos de Teams enviados sobre esta auditoría. Lo ven el responsable y los administradores.' },

  // Catálogo
  { roles: [ADMIN, MANAGER, VIEWER], route: '/audits', target: t('catalogo'), title: 'Catálogo de auditorías', text: 'La lista de auditorías del programa del año, con su norma, cliente y grupo responsable.' },
  { roles: [ADMIN], route: '/audits', target: t('catalogo-acciones'), title: 'Nueva auditoría', text: '«+ Nueva auditoría» da de alta una auditoría con sus fechas.' },
  { roles: [ADMIN, MANAGER, VIEWER], route: '/audits', target: t('catalogo-filtros'), title: 'Filtros', keywords: 'buscar', text: 'Busca por nombre, norma o cliente y filtra por año, tipo, cliente y grupo.' },
  { roles: [ADMIN, MANAGER, VIEWER], route: '/audits', target: t('catalogo-tabla'), title: 'Lista del catálogo', text: 'Haz clic en una auditoría para ver su definición y todas sus fechas programadas.' },

  // Validaciones
  { roles: [ADMIN], route: '/validations', target: t('validaciones-registros'), title: 'Registros por validar', text: 'Auditorías registradas que esperan revisión. Ábrelas para revisar la evidencia y «Validar» o «Rechazar».' },
  { roles: [ADMIN], route: '/validations', target: t('validaciones-reprogramaciones'), title: 'Solicitudes de reprogramación', text: 'Cambios de fecha pedidos por los responsables, con la fecha nueva y el motivo. Ábrelas para aprobar o rechazar.' },

  // Reportes
  { roles: [ADMIN, MANAGER], route: '/reports', target: t('reportes'), title: 'Reportes de cumplimiento', text: 'Cumplimiento a tiempo = realizadas a tiempo / exigibles. N/A cuando nada es exigible todavía.' },
  { roles: [ADMIN, MANAGER], route: '/reports', target: t('reportes-acciones'), title: 'Año y exportar', text: 'Cambia el año y descarga el programa en Excel o PDF.' },
  { roles: [ADMIN, MANAGER], route: '/reports', target: t('reportes-totales'), title: 'Totales del año', text: 'Cumplimiento a tiempo, cumplimiento total, programadas y vencidas abiertas.' },
  { roles: [ADMIN, MANAGER], route: '/reports', target: t('reportes-grafica'), title: 'Cumplimiento por mes', text: 'La gráfica del cumplimiento de cada mes del año.' },
  { roles: [ADMIN, MANAGER], route: '/reports', target: t('reportes-detalle'), title: 'Detalle', text: 'La tabla de cumplimiento agrupada por mes, tipo, cliente, grupo o responsable.' },

  // Mi perfil
  { roles: TODOS, route: '/profile', target: t('perfil-datos'), title: 'Datos personales', text: 'Tu nombre, número de empleado, departamento y puesto. Abajo ves tus roles y grupos.' },
  { roles: TODOS, route: '/profile', target: t('perfil-contrasena'), title: 'Cambiar contraseña', keywords: 'password', text: 'Mínimo 10 caracteres, con letras y números. Al cambiarla se cierran tus otras sesiones.' },
  { roles: TODOS, route: '/profile', target: t('perfil-notificaciones'), title: 'Notificaciones', keywords: 'correo copia', text: 'Los avisos siempre llegan por Teams. Si la planta lo permite, aquí activas la copia por correo.' },

  // Administración
  { roles: [ADMIN], route: '/admin/users', target: t('usuarios-filtros'), title: 'Usuarios: filtros', text: 'Busca por nombre, correo o departamento y filtra por rol o estado.' },
  { roles: [ADMIN], route: '/admin/users', target: t('usuarios-tabla'), title: 'Usuarios', keywords: 'asignar rol', text: 'Los usuarios se registran solos y entran como Consulta.\n• «Editar» asigna roles y el jefe directo (escalación N1).\n• «Reasignar» pasa sus auditorías a otra persona.\n• «Desactivar» le quita el acceso.' },
  { roles: [ADMIN], route: '/admin/groups', target: t('grupos'), title: 'Grupos responsables', text: 'Equipos dueños de las auditorías: sus miembros pueden registrar las auditorías del grupo.' },
  { roles: [ADMIN], route: '/admin/groups', target: t('grupos-acciones'), title: 'Nuevo grupo', text: '«+ Nuevo grupo» crea un equipo; después le agregas miembros desde su detalle.' },
  { roles: [ADMIN], route: '/admin/groups', target: t('grupos-tabla'), title: 'Lista de grupos', text: 'Haz clic en un grupo para ver sus miembros y sus auditorías asignadas.' },
  { roles: [ADMIN], route: '/admin/calendar', target: t('dias-agregar'), title: 'Agregar día no laborable', keywords: 'festivo vacaciones', text: 'Elige la fecha y una descripción. En esos días no se envían avisos.' },
  { roles: [ADMIN], route: '/admin/calendar', target: t('dias-calendario'), title: 'Calendario', text: 'Los días no laborables del año elegido; «Eliminar» quita uno.' },
  { roles: [ADMIN], route: '/admin/import', target: t('importar-archivo'), title: 'Importar el Excel', keywords: 'cargar subir xlsx', text: 'Elige el año y sube el archivo .xlsx del programa. Revisas la vista previa, corriges y confirmas.' },
  { roles: [ADMIN], route: '/admin/import', target: t('importar-cambio-anio'), title: 'Cambio de año', keywords: 'rollover copiar siguiente', text: 'Copia las auditorías activas de un año al siguiente, en los mismos meses. Úsalo si el programa nuevo no viene en Excel.' },
  { roles: [ADMIN], route: '/admin/notification-rules', target: t('reglas-acciones'), title: 'Nueva regla', text: '«+ Nueva regla» crea reglas con otros recordatorios o escalaciones.' },
  { roles: [ADMIN], route: '/admin/notification-rules', target: t('reglas-lista'), title: 'Reglas de notificación', keywords: 'recordatorios escalacion dias', text: 'La regla «General» aplica a todas las auditorías; una auditoría puede usar otra regla desde su edición.' },
  { roles: [ADMIN], route: '/admin/notifications', target: t('notificaciones-filtros'), title: 'Filtros', text: 'Filtra por estado, tipo de aviso y fechas.' },
  { roles: [ADMIN], route: '/admin/notifications', target: t('notificaciones-tabla'), title: 'Notificaciones enviadas', keywords: 'bitacora fallidas reintentar', text: 'Todo lo enviado por Teams. Los fallos se reintentan solos hasta 3 veces; también puedes usar «Reintentar».' },
  { roles: [ADMIN], route: '/admin/changelog', target: t('bitacora-filtros'), title: 'Filtros', text: 'Filtra por entidad, acción y fechas.' },
  { roles: [ADMIN], route: '/admin/changelog', target: t('bitacora-tabla'), title: 'Bitácora de cambios', keywords: 'auditoria quien cambio', text: 'Registro inalterable: quién cambió qué, cuándo, el antes y el después, y el motivo.' },
  { roles: [ADMIN], route: '/admin/settings', target: t('config-teams'), title: 'Notificaciones por Teams', text: 'Canal de Calidad, copia por correo, gerente de planta para la escalación N3 y botones para probar el flujo.' },
  { roles: [ADMIN], route: '/admin/settings', target: t('config-horarios'), title: 'Horarios', text: 'La hora del envío diario y el día y hora del resumen semanal (hora de Ciudad de México).' },
  { roles: [ADMIN], route: '/admin/settings', target: t('config-indicadores'), title: 'Indicadores de cumplimiento', text: 'Elige si el indicador principal es el cumplimiento total o a tiempo, y cómo cuentan las reprogramaciones tardías. Guarda con «Guardar configuración».' },
  { roles: [ADMIN], route: '/admin/otto-questions', target: t('otto-aviso'), title: 'Preguntas a OTTO', text: 'Lo que la gente me preguntó y no supe responder. Es anónimo y oculta números y correos.' },
  { roles: [ADMIN], route: '/admin/otto-questions', target: t('otto-pestanas'), title: 'Pendientes y revisadas', text: 'Revisa las pendientes; si una se repite, pide agregarla como pregunta frecuente.' },
  { roles: [ADMIN], route: '/admin/otto-questions', target: t('otto-tabla'), title: 'Preguntas', text: 'Qué escribió, qué ofrecí, qué pasó y en qué pantalla. «Marcar revisada» la pasa a Revisadas.' },
];

/** Pasos del recorrido que puede ver un usuario con estos roles (sin el campo `roles`). */
export function tourPara(roles = []) {
  return PASOS.filter((p) => p.roles.some((r) => roles.includes(r))).map(({ roles: _r, ...paso }) => paso);
}

/** Recorrido completo (todos los roles): para scripts/probar-otto.mjs. */
export const TOUR = tourPara(TODOS);
