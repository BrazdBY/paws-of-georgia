# Шаблон issue и задачи для ИИ

Первая часть повторяет форму «Feature proposal» на GitHub. Её заполняют на английском и отправляют после просмотра человеком. Для ошибки используйте форму «Bug report». Уязвимости сюда не пишут, см. [SECURITY.md](../../../SECURITY.md).

## 1. Issue

```md
Title: [Feature]: short outcome

User need and proposed outcome
- Who needs it and why:
- Now:
- After the change:

Acceptance criteria and testing approach
- [ ] Visible result:
- [ ] Forbidden or error case:
- [ ] What must not change:
- Tests:

Review scope
- Synthetic data only: yes
- Affects identity, payments, data, CI or deployment: yes / no
```

## 2. Задача для ИИ

Используется после согласия мейнтейнера.

```md
Issue: ссылка
Задача в бэклоге: B-xx
Входит:
Не входит:
Вероятные файлы:
Решения из обсуждения:

Работай по docs/sdlc/04-ai-development.md, начни с шага 3.
Сначала покажи план. В конце сообщи, что изменено, что проверено и что нет.
```
