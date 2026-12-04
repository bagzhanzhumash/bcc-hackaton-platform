#!/usr/bin/env bash
# Запуск QA-агента Preflight на Claude Fable 5.2 в Claude Code.
#   ./run-qa.sh                      — сообщение запуска из prompts/qa-run.txt
#   ./run-qa.sh prompts/other.txt    — другой файл с сообщением запуска
# Сессия интерактивная: видно, что делает агент, команды одобряешь ты.
set -euo pipefail
cd "$(dirname "$0")"

run_file="${1:-prompts/qa-run.txt}"
run_id="$(date +%Y%m%d-%H%M)"
mkdir -p "runs/$run_id"

if pgrep -x BCCGalaxy >/dev/null; then
  echo "BCCGalaxy открыта. Закрой её (⌘Q): агенту нужна единственная копия IDE." >&2
  exit 1
fi

message="$(sed "s/{{RUN_ID}}/$run_id/g" "$run_file")"
echo "Прогон $run_id, результаты: runs/$run_id/"

exec claude \
  --model claude-fable-5-2 \
  --effort high \
  --append-system-prompt "$(cat prompts/qa-agent-system.txt)" \
  --add-dir "$HOME/Downloads/bcc-hackathon-starter" \
  "$message"
