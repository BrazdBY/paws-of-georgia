# ИИ-фабрика

Очередь задач — это issue с меткой `ai-ready`. Фабрика берёт самую старую, делает её в ветке `ai/issue-<номер>`, запускает три проверки, открывает PR и берёт следующую. Работает в GitHub Actions, компьютер может быть выключен. Весь код — в [ai-factory.yml](../.github/workflows/ai-factory.yml).

## Как пользоваться

1. Создайте issue: что нужно и как понять, что готово. Одна небольшая задача — один issue.
2. Поставьте метку `ai-ready`. Это ваше разрешение на ветку и PR.
3. Проверьте PR и слейте его. Issue закроется сам.

| Что видите | Что это значит | Что делать |
| --- | --- | --- |
| `ai-ready` | В очереди или в работе | Ничего |
| Метки нет, есть PR | Готово к проверке | Слить или вернуть |
| `ai-blocked` | Нужны вы, причина в комментарии | Ответить в issue и снова поставить `ai-ready` |

**Вернуть на доработку:** напишите комментарий в issue (не в PR) и снова поставьте `ai-ready`. Фабрика продолжит ту же ветку и тот же PR.

**Остановить:** вкладка Actions → AI factory → «…» → Disable workflow.

## Границы

- Фабрика читает только issue и комментарии владельца репозитория. Чужой текст до ИИ не доходит.
- PR сливает только человек. Файлы в `.github/` фабрика не меняет.
- Каждая задача начинается от `main`. Если задача зависит от другой, ставьте метку после слияния первой.
- Сама фабрика браузер не открывает. Проверки в браузере запускаются в PR после кнопки **Approve workflows to run**. Нажмите её перед слиянием.
- Уязвимости не описывайте в issue: репозиторий публичный. См. [SECURITY.md](../SECURITY.md).

## Настройка, один раз

Замените `OWNER` на свой логин GitHub. Нужны `gh` с выполненным входом и подписка Claude.

1. Во вкладке Actions форка нажмите кнопку включения workflows.
2. Выполните:

   ```sh
   gh repo edit OWNER/paws-of-georgia --enable-issues
   gh label create ai-ready --repo OWNER/paws-of-georgia --color 0E8A16 --description "Queued for the AI factory"
   gh label create ai-blocked --repo OWNER/paws-of-georgia --color D93F0B --description "The AI factory needs the owner"
   gh api -X PUT repos/OWNER/paws-of-georgia/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=true
   ```

   Последняя команда разрешает Actions создавать PR.
3. Выполните `claude setup-token`, затем `gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo OWNER/paws-of-georgia` и вставьте токен. Он действует год и расходует лимиты вашей подписки.
4. Слейте `ai-factory.yml` в `main` форка: из другой ветки он не запустится.

Если лимит подписки исчерпан, задача остаётся в очереди, и фабрика пробует снова каждые три часа.
