# 03. Архитектура

## Как устроено сейчас

Одна страница `index.html` содержит все разделы. Скрипты подключаются обычными тегами `<script>`, делят общую область видимости и выполняются по порядку. Сети и сервера нет.

```mermaid
flowchart TD
  HTML[index.html: все разделы] --> Router[router.js: адреса и доступ]
  Router --> Impact[impact.js: корзина, взносы, лента, опекун]
  Router --> Badges[badges.js: значки и PNG]
  Impact --> Catalog[catalog.js: каталог, диалог, общие функции]
  Badges --> Impact
  Catalog --> Data[demo-data.js: примеры]
  Impact --> Data
  Catalog --> I18n[i18n.js + lang-ka.js, lang-ru.js]
  I18n --> Store[demo-store.js: хранилище и вход]
  Impact --> Store
  Store --> LS[(localStorage)]
```

**Порядок загрузки:** `demo-store` → `lang-ka` → `lang-ru` → `i18n` → `demo-data` → `catalog` → `impact` → `badges` → `router`. Последний запускает первую отрисовку. Менять порядок нельзя без проверки зависимостей.

### Модули

| Файл | Отвечает за | Важные функции |
| --- | --- | --- |
| `demo-store.js` | Чтение и запись `localStorage`, имитация входа | `PawsStore`, `PawsAuth` |
| `i18n.js` | Выбор языка и перевод | `tr`, `msg`, `setLanguage` |
| `demo-data.js` | Потребности, собаки, начальные записи | `needs`, `dogConfig`, `seedRecords`, `seedEvents` |
| `catalog.js` | Каталог, диалог, зал славы, общие помощники | `esc`, `q`, `toast`, `clickActions` |
| `impact.js` | Корзина, взносы, лента, форма опекуна, фильтры собак | `loadSaved`, `confirmPledge`, `publishEvent`, `entriesFor`, `canSeeSupporter` |
| `badges.js` | Правила значков, картинки, отправка | `achievementsFor`, `createBadgePng` |
| `router.js` | Адреса, имитация доступа, отрисовка страницы | `routePolicy`, `routeFor`, `renderRoute`, `navigate` |

### Адреса

| Адрес | Доступ |
| --- | --- |
| `/`, `/give`, `/dogs`, `/dogs/:dog`, `/fundraise`, `/hall-of-fame`, `/transparency`, `/members` | Все |
| `/members/impact` | Донор |
| `/members/caregiver` | Опекун, координатор |
| `/members/badges` | Любой вошедший |

Параметры: `?status=` фильтрует собак, `?view=supporters` открывает закрытую ленту, `?next=` хранит адрес возврата после входа, `?ambassador=` и `?goal=` — данные персональной ссылки. Старые адреса и якоря описаны в `aliases` и `legacyHashes`.

### Данные в браузере

| Ключ | Содержимое |
| --- | --- |
| `pog-impact-v2` | `{ records, events }`: взносы и лента |
| `pog-cart` | Корзина. Ключ — потребность (`food`) либо собака, вертикальная черта и потребность (`cartKey`), значение — количество |
| `pog-session` | Роль: `donor`, `caregiver` или `coordinator` |
| `pog-language` | `en`, `ka` или `ru` |

**Взнос (`records`):** `id`, `dog` (или `pooled`), `need`, `units`, `amount`, `spentAmount`, `stage`, `donorId`, `at`, `sample`.

**Событие (`events`):** `id`, `dog`, `type` (`photo`, `milestone`, `need`, `allocation`, `spent`, `verified`), `title`, `note`, `visibility` (`public`, `supporters`), `at`, `photos`, `allocation`, `expenseAmount`, `reference`, `milestone`, `createdBy`, `sample`.

При несовместимом изменении формата нужна новая версия ключа или преобразование старых данных, как в `localPhoto`.

### Состояния

```mermaid
stateDiagram-v2
  direction LR
  state "0 Получено" as S0
  state "1 Распределено" as S1
  state "2 Потрачено" as S2
  state "3 Подтверждено" as S3
  S0 --> S1
  S1 --> S2: координатор записал расход
  S2 --> S3: координатор подтвердил результат
```

В демо взнос создаётся сразу в состоянии 1. Путь собаки: спасена → передержка → медицинская готовность → подготовка к поездке → усыновлена.

### Решения, которые нужно сохранять

- Перед изменением данных вызывается `loadSaved()`, чтобы не затереть запись другой вкладки.
- Корзина очищается до записи взноса и возвращается при ошибке, поэтому взнос не задваивается.
- Значения из адреса страницы считаются недоверенными и проверяются по списку допустимых.
- Обработчики кликов подключаются через `data-*`, а не через `onclick`.
- Текст пользователя выводится через `esc()` или `textContent` и не переводится.
- Правило `rewrites` одно на все страницы. Локальный сервер отдаёт только файлы из явного списка.

## Граница безопасности

Сейчас её нет. Роли, видимость и суммы можно изменить в браузере, все данные доступны в исходном коде. CSP и экранирование защищают от внедрения скриптов, но не заменяют проверку прав.

## Куда движется система

Основной документ — [stage-1-system-design.md](../stage-1-system-design.md). Предложен модульный монолит: Next.js, TypeScript, PostgreSQL/Supabase, Vercel и внешний платёжный провайдер. Стек ещё не утверждён (D-03).

| Демо | Что заменяет в Stage 1 |
| --- | --- |
| `PawsAuth`, `routePolicy.roles` | Вход и проверка прав на сервере по роли, назначению и владению |
| `PawsStore`, `pog-impact-v2` | API и база данных с миграциями |
| `records` | `Donation`, `Allocation`, `Expense`, `ExpenseAllocation` |
| `events` | `CareEvent`, `Media`, `AuditEvent` |
| Событие `need` | `FundingRequest` с одобрением |
| `confirmPledge` | Оплата у провайдера и обработка подписанного уведомления |
| `canSeeSupporter`, `entriesFor` | Выборка на сервере; клиент получает только разрешённое |
| `photoToJpeg` | Проверка, очистка метаданных и закрытое хранилище |
| `achievementsFor` | Расчёт по подтверждённым событиям |

**Из демо переносятся** сценарии, тексты, переводы и внешний вид. **Не переносятся** формат денег, идентификаторы ролей, хранение фото в браузере и проверки доступа.
