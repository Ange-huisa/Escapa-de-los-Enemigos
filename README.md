# Escapa de los enemigos

Videojuego escolar del Caso 2. El objetivo es sobrevivir el mayor tiempo posible evitando a los enemigos.

## Archivos
- `index.html`: estructura de la página.
- `style.css`: estilos y diseño adaptable.
- `script.js`: movimiento, colisiones, vidas, tiempo y dificultad progresiva.

## Cómo jugar
- Moverse: flechas del teclado o W, A, S, D.
- Pausar: botón **Pausar** o tecla **P**.
- El jugador comienza con 3 vidas.
- Al tocar un enemigo pierde una vida.
- Cada 10 segundos aumenta la velocidad y puede aparecer otro enemigo.
- La partida termina cuando las vidas llegan a cero.

## Publicar en GitHub Pages
1. Crea un repositorio en GitHub.
2. Sube `index.html`, `style.css`, `script.js` y `README.md` a la raíz del repositorio.
3. Entra a **Settings → Pages**.
4. En **Build and deployment**, elige **Deploy from a branch**.
5. Selecciona la rama `main` y la carpeta `/(root)`, y guarda.
6. Espera a que GitHub Pages publique el sitio.

No cambies los nombres de los archivos porque `index.html` enlaza `style.css` y `script.js`.
