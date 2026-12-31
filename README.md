# Pulas Tracker

App web instalable (PWA) para llevar el registro de pulas. Funciona **sin internet**: guarda todo en el celular y sincroniza con Supabase cuando hay conexión.

## Reglas implementadas
- Todos empiezan con 100 puntos (configurable).
- Cada mano: se marca quién **ganó** (se acabó las cartas, resta 0) y se capturan los puntos que le quedaron a los demás.
- Quien queda con menos de 0 sale; con 0 exacto se salva. Los demás también "libran".
- Los que salen pueden re-entrar con el puntaje del que libró con menos puntos.
- **Límite de salidas** (por pula, 4 por defecto): a la salida número N ya no se puede re-entrar. Con 0 es amistoso, sin límite. Si alguien llega al límite, la app pregunta si la pula permite seguir y se puede quitar el límite con un toque.
- La pula la gana quien queda al final (se sugiere solo cuando queda un jugador).
- **Dinero:** cada jugador pone la apuesta ($20 por defecto) y el ganador se lleva el bote. La pestaña **Cuentas** junta las pulas de un mismo día (una sentada) y dice quién le paga a quién con el menor número de pagos. El ranking también muestra el dinero acumulado.

## Probar en la PC
```
npm start        # abre http://localhost:8080
npm test         # pruebas de la lógica
```
(`npm start` usa Python: `python -m http.server 8080`.)

## Probar en tu celular antes de publicar
1. Con la PC y el celular en la misma WiFi, averigua la IP de la PC con `ipconfig` (Dirección IPv4, por ejemplo 192.168.1.20).
2. En el celular abre `http://192.168.1.20:8080`. Si no abre, permite Python en el Firewall de Windows.
3. Así se prueba la interfaz, pero la instalación como app y el modo sin internet solo funcionan con HTTPS (al publicar en GitHub Pages) o en `localhost`.
4. Para ver la vista de celular en la PC: Chrome > F12 > icono de celular (Ctrl+Shift+M).

## Publicar cambios
Ver [PUBLICAR.md](./PUBLICAR.md) para subir una versión nueva a GitHub Pages.

## Publicar (gratis, con HTTPS, necesario para instalar la app)
1. Sube esta carpeta a un repo de GitHub y activa **Settings > Pages** (rama main, carpeta raíz).
2. En el celular abre la URL, menú del navegador > **Agregar a pantalla de inicio / Instalar app**.
3. Ábrela una vez con internet para que se guarde; después funciona offline.

## Nube (para compartir datos entre celulares)
1. Crea un proyecto en supabase.com, ejecuta `supabase/schema.sql` en el SQL Editor.
2. Authentication > Users > crea **un usuario familiar** (correo y contraseña). Desactiva el registro público (Authentication > Sign In / Providers > Allow new users to sign up).
3. Copia la URL y la anon key (Settings > API) a `config.js`.
4. En cada celular: pestaña **Nube** > entra con la cuenta familiar. Desde ahí se sube y baja solo.

Si dos celulares editan lo mismo sin conexión, gana el cambio más reciente. Para evitar choques, usa un solo celular por pula.
