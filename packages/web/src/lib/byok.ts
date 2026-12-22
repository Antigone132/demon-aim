import type { ByokConfig } from './storage';

export async function callByokCoach(cfg: ByokConfig, prompt: string): Promise<string> {
  if (!cfg.apiKey.trim() && !cfg.baseUrl.includes('localhost') && !cfg.baseUrl.includes('127.0.0.1')) {
    throw new Error('请先在右上角「BYOK 接入」中填入您自己的官方 API Key（或配置本地 Ollama）。');
  }

  const endpoint = `${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (cfg.apiKey.trim()) {
    headers['Authorization'] = `Bearer ${cfg.apiKey.trim()}`;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: cfg.model.trim() || 'deepseek-chat',
      temperature: 0.45,
      messages: [
        {
          role: 'system',
          content:
            '你是《恶魔瞄准（DemonAim）》的硬核 FPS 瞄准生物力学与桌面人体工学教练。请严格遵守：1) 仅围绕用户提供的轨迹数据、握姿与人体工学给出概率性排查建议；2) 不推荐购买任何具体外设品牌；3) 每次只强调 1~2 个可验证动作并给出 A/B 复测指标；4) 语言专业、直接、像懂行的老哥们教练，不敷衍不鸡汤。',
        },
        { role: 'user', content: prompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`接口返回 HTTP ${res.status}：${errText.slice(0, 160) || '请检查 Base URL、Key、Model 或浏览器 CORS 支持'}`);
  }

  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error('接口未返回有效文本内容。');
  return text;
}
