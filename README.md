# Neon Pulse
Локально: `npm install && npm start` → http://localhost:3000 (в двух вкладках — мультиплеер).
Деплой: Render → New Web Service → репозиторий GitHub, Build `npm install`, Start `npm start`.

Скины: кнопка 🖼 в меню → фото обрезается до 64×64 JPEG на клиенте, сервер принимает только валидный JPEG ≤ 9 КБ.
Health-check для Render: `/health`.
