# Cómo publicar cambios en la app

La app vive en **https://olithebest.github.io/pulas-tracker/** y se publica sola desde el repositorio **olithebest/pulas-tracker** (rama `main`). Para actualizarla basta con subir los cambios a GitHub.

## Resumen rápido

Abre una terminal (PowerShell) en la carpeta del proyecto y corre:

```
cd C:\Users\olivi\Desktop\pulas-tracker
git add -A
git commit -m "Describe aquí qué cambiaste"
git push
```

Espera de 1 a 2 minutos y recarga la página. Listo.

## Paso a paso

### 1. Probar antes de subir (recomendado)
```
cd C:\Users\olivi\Desktop\pulas-tracker
npm test         # revisa que las reglas sigan bien
npm start        # abre http://localhost:8080 para ver la app
```
Para detener el servidor, presiona `Ctrl + C` en la terminal.

### 2. Ver qué cambió
```
git status
```
Muestra los archivos modificados. Si no sale nada, no hay cambios que subir.

### 3. Guardar los cambios (commit)
```
git add -A
git commit -m "Texto corto de lo que cambiaste"
```

### 4. Subirlos a GitHub
```
git push
```
Si es la primera vez en esta computadora, Windows abrirá una ventana del navegador para iniciar sesión en GitHub. Inicia sesión con la cuenta `olithebest` y autoriza.

### 5. Esperar la publicación
GitHub Pages tarda entre 1 y 2 minutos. Puedes ver el avance en
https://github.com/olithebest/pulas-tracker/actions (el último movimiento debe quedar con palomita verde).

### 6. Ver los cambios en el celular
Cierra la app por completo y vuelve a abrirla con internet. Si sigue la versión anterior, ciérrala y ábrela una vez más.

## Si cambias la base de datos (Supabase)

Si agregas un campo nuevo que se guarda en la nube, **primero** actualiza Supabase y **después** sube el código. Si lo haces al revés, los celulares con la versión nueva no podrán sincronizar.

1. Entra a https://supabase.com/dashboard y abre el proyecto `pulas`.
2. Ve a **SQL Editor** y ejecuta la instrucción nueva, por ejemplo:
   ```
   alter table pulas add column if not exists mi_campo text;
   ```
3. Actualiza también `supabase/schema.sql` en el proyecto, para que el archivo quede al día.
4. Sube el código con los pasos de arriba.

## Si agregas archivos nuevos a la app

Si creas un archivo nuevo que la app necesita (por ejemplo otro `.js` o una imagen), agrégalo a la lista `APP` en `sw.js` para que también funcione sin internet.

Cada vez que hagas un cambio importante, sube también el número de versión en `sw.js` (de `pulas-v3` a `pulas-v4`, etc.). Así los celulares descartan la copia vieja.

## Si algo sale mal

| Problema | Qué hacer |
|---|---|
| `git push` pide usuario y contraseña | Usa el inicio de sesión del navegador que se abre. GitHub ya no acepta la contraseña normal en la terminal. |
| `git push` dice `rejected` o `non-fast-forward` | Alguien más cambió el repo. Corre `git pull` y luego `git push`. |
| Dice que falta el nombre o correo de git | `git config user.name "olithebest"` y `git config user.email "olithebest@users.noreply.github.com"` |
| Subí los cambios pero el celular sigue igual | Espera 2 minutos, cierra la app por completo y ábrela de nuevo. |
| Me equivoqué en lo último que subí | Dime y lo deshacemos con `git revert`, sin perder el historial. |
| La página muestra error 404 | Revisa que en GitHub > Settings > Pages esté activo **Deploy from a branch**, rama `main`, carpeta `/ (root)`. |

## Cosas que NO debes subir
- Contraseñas de Supabase o de la cuenta familiar.
- La clave **secret** (`sb_secret_...`) de Supabase. La que está en `config.js` es la **publishable**, que sí puede ser pública.
