---
name: portable-linux-deploy
description: >-
  Use this skill when configuring Next.js build settings, environment variables,
  file paths, Dockerfile, or docker-compose to keep the app portable between
  Windows local development and the user's home Linux server.
---

# Portabilidad Local (Windows) → Servidor Linux / Hosting

Este skill garantiza que todo lo desarrollado en Windows funcione sin fricción cuando el usuario decida mover la aplicación a su servidor Linux casero con disco duro adjunto (o a un hosting).

## 1. Reglas Obligatorias de Portabilidad
1. **Rutas agnósticas de OS:** Usar siempre `path.join(...)` y leer la ubicación persistente desde `process.env.DATA_DIR || path.join(process.cwd(), 'data')`.
2. **Separación Código vs Datos:** Ningún archivo generado por el usuario (`journal.db`, `media/`, `inbox/`) vive dentro de `src/` o `public/`. Todo dato persistente vive exclusivamente dentro de `DATA_DIR` (excluido en `.gitignore`).
3. **Next.js `standalone`:** Configurar `output: 'standalone'` en `next.config.*` para builds ligeros en servidores Linux de bajos recursos (2–4 GB RAM).
4. **Cuidado con `better-sqlite3` en Docker/Linux:**
   - Al preparar el `Dockerfile`, compilar dependencias nativas en el stage de build para arquitectura Linux (`node:22-alpine` o `node:22-slim`) y montar `DATA_DIR=/app/data` como volumen persistente en el disco duro del servidor Linux.
   - Recordar que **SQLite siempre debe residir en un disco local del mismo host donde corre Next.js** (nunca montar `journal.db` sobre una carpeta remota SMB/NFS).

## 2. Checklist de Despliegue (Cuando el usuario decida migrar)
- Incluir un archivo `.env.example` documentado (`DATA_DIR=./data`, `PORT=3000`).
- Incluir un `Dockerfile` y `docker-compose.yml` listos con volumen mapeado (ej. `/mnt/disco-externo/trading-journal-data:/app/data`), y un script o nota clara de backup nocturno simple de `journal.db` + `media/`.
- Verificar que `npm run build` ejecute limpio sin errores de TypeScript ni rutas rotas.
