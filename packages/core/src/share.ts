import type { DiagnosisReport, PkSharePayload } from './types.js';

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  const b64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64url: string): string {
  const pad = b64url.length % 4 === 0 ? '' : '='.repeat(4 - (b64url.length % 4));
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + pad;
  if (typeof atob === 'function') {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(b64, 'base64').toString('utf8');
}

export function encodePkPayload(report: DiagnosisReport, nick = '恶魔测试者'): string {
  const r = report.metrics.radarScores;
  const compact = {
    n: nick.slice(0, 14),
    g: report.profile.game === 'cs2' ? 'c' : 'v',
    cm: report.profile.cm360,
    m: report.mbti.code,
    s: report.twelveStyle.name,
    sc: report.metrics.overallScore,
    gr: report.metrics.grade,
    o: report.metrics.overshootRate,
    u: report.metrics.undershootRate,
    j: report.metrics.jitterIndex,
    a: report.metrics.arcDeviation,
    rt: report.metrics.avgReactionMs,
    rd: [r.braking, r.straightness, r.micro, r.smoothness, r.speed, r.vertical],
  };
  return toBase64Url(JSON.stringify(compact));
}

export function decodePkPayload(code: string): PkSharePayload | null {
  try {
    const parsed = JSON.parse(fromBase64Url(code.trim()));
    if (!parsed || !parsed.m || !Array.isArray(parsed.rd) || parsed.rd.length !== 6) return null;
    return {
      nick: String(parsed.n || '神秘基友'),
      game: parsed.g === 'c' ? 'cs2' : 'valorant',
      cm360: Number(parsed.cm) || 45,
      mbti: String(parsed.m),
      styleName: String(parsed.s || '中敏万花筒'),
      score: Number(parsed.sc) || 650,
      grade: String(parsed.gr || 'A'),
      overshoot: Number(parsed.o) || 0,
      undershoot: Number(parsed.u) || 0,
      jitter: Number(parsed.j) || 0,
      arc: Number(parsed.a) || 0,
      reaction: Number(parsed.rt) || 260,
      radar: parsed.rd.map((x: unknown) => Number(x) || 50) as [number, number, number, number, number, number],
    };
  } catch {
    return null;
  }
}
