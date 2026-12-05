import { bi } from '../utils/i18n';
import type { ToolEvent } from '../types';

export class RunBudget {
  requests = 0;
  calls = 0;
  completed = 0;
  exhausted = false;
  constructor(readonly limit: number) {}
  reserve(requests:number, calls:number) {
    if (this.exhausted || this.requests + requests > this.limit || this.calls + calls > this.limit * 10) {
      this.exhausted = true;
      return false;
    }
    this.requests += requests;
    this.calls += calls;
    return true;
  }
  report() {
    return bi(`Shared turn budget reached (${this.requests} model requests, ${this.completed} successful tools). Results were kept. Review them before continuing in a new turn.`,
      `已达到本轮共享预算（${this.requests} 次模型请求，${this.completed} 次工具调用成功）。结果已保留，核对后可在下一轮继续。`);
  }
}

/** Inspect search results, never edits or intentionally repeated verification reads. */
export class SearchProgress {
  private recent: string[] = [];
  readonly blocked = new Set<string>();
  reset() { this.recent = []; this.blocked.clear(); }
  observe(name:string, result:string) {
    if (!/search|grep|related_notes|paper_evidence/.test(name) || name==='tool_search') return '';
    const urls = [...new Set(result.match(/https?:\/\/[^\s<>"\])]+/g) ?? [])].sort();
    const key = urls.length ? urls.join('\n') : result.trim().replace(/\s+/g,' ');
    if (!key || key.length > 60000) return '';
    this.recent.push(key);
    if (this.recent.length > 8) this.recent.shift();
    const repeats = this.recent.filter(x=>x===key).length;
    if (repeats >= 3) this.blocked.add(name);
    return repeats >= 2 ? 'Repeated search evidence. Inspect a source directly, change approach or report the gap.' : '';
  }
}

export function openSteps(event: ToolEvent) {
  const items = event.args.items;
  return Array.isArray(items) ? items.filter(item=>item.status !== 'completed').map(item=>String(item.content).slice(0,180)) : [];
}
