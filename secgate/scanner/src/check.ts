// npm run check — есть ли ключи, проходит ли прокси банка, существуют ли модели.
import Anthropic from '@anthropic-ai/sdk';
import { config } from './env';

const ok = (s: string) => console.log('  \x1b[32m✓\x1b[0m ' + s);
const bad = (s: string) => console.log('  \x1b[31m✗\x1b[0m ' + s);

console.log('\n  Проверка окружения движка\n');
console.log(`  Прокси: ${process.env.HTTPS_PROXY || process.env.HTTP_PROXY || 'не задан'}`);

if (!config.hasDeepseek()) bad('DEEPSEEK_API_KEY не задан (scanner/.env)');
else {
  try {
    const res = await fetch(config.deepseekBase() + '/models', {
      headers: { authorization: 'Bearer ' + config.deepseekKey() },
      signal: AbortSignal.timeout(20_000)
    });
    if (!res.ok) bad(`DeepSeek ответил ${res.status}: ${(await res.text()).slice(0, 160)}`);
    else {
      const data = (await res.json()) as { data?: { id: string }[] };
      const ids = (data.data || []).map((m) => m.id);
      ok(`DeepSeek доступен, модели: ${ids.join(', ')}`);
      if (ids.includes(config.deepseekModel())) ok(`модель ${config.deepseekModel()} есть`);
      else bad(`модели ${config.deepseekModel()} нет в списке — поправьте DEEPSEEK_MODEL`);
    }
  } catch (e) {
    bad('DeepSeek недоступен: ' + (e instanceof Error ? e.message : String(e)));
  }
}

if (!config.hasClaude()) bad('ANTHROPIC_API_KEY не задан — оркестратором будет DeepSeek');
else {
  try {
    const m = await new Anthropic().models.retrieve(config.claudeModel());
    ok(`Claude доступен: ${m.id}`);
  } catch (e) {
    bad('Claude недоступен: ' + (e instanceof Error ? e.message : String(e)));
  }
}
console.log('');
