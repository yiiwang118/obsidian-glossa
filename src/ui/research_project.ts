import { Modal, Notice, TFolder } from 'obsidian';
import type GlossaPlugin from '../main';
import { activeFindings, projectScope, validProject, type ResearchProject } from '../context/research_project';
import { bi } from '../utils/i18n';
import { errorMessage } from '../utils/unknown_data';

export function editProject(plugin: GlossaPlugin, id: string, after?: () => void, draft = '', origin = '') {
  const folder = plugin.store.listFolders().find(f => f.id === id);
  if (!folder) return;
  const old = folder.project;
  const p: ResearchProject = old && validProject(old) ? old : { root:'', conventions:'', enabled:true, findings:[] };
  const modal = new Modal(plugin.app);
  modal.setTitle(folder.name);
  const form = modal.contentEl.createDiv({cls:'nc-project-form'});
  const field = (title:string) => form.createEl('label',{text:title});
  const enabled = field(bi('Use project context', '启用项目上下文')).createEl('input',{type:'checkbox'});
  enabled.checked = p.enabled;
  const root = field(bi('Vault folder (API tool scope)', '资料目录（API 工具范围）')).createEl('input');
  root.value = p.root;
  const rules = field(bi('Terms and conventions','术语和约定')).createEl('textarea');
  rules.value = p.conventions; rules.maxLength = 3000;
  const active = activeFindings(p);
  const history = form.createEl('details');
  history.createEl('summary',{text:bi('Confirmed findings and history','已确认的结论与历史') + ' · ' + active.length});
  p.findings.forEach((f,i) => {
    const next = p.findings.findIndex(x => x.replaces === i);
    history.createEl('p',{text:'#'+(i+1)+(next >= 0 ? ' → #'+(next+1) : '')+' · '+new Date(f.confirmed).toLocaleString()+' · '+f.source+'\n'+(f.text || bi('Withdrawn','已撤回'))});
  });
  const choice = field(bi('Finding','结论')).createEl('select');
  choice.createEl('option',{value:'',text:bi('Add a finding (optional)','新增结论（可选）')});
  for (const f of active) choice.createEl('option',{value:String(f.index),text:bi('Replace #','替换 #')+(f.index+1)+' '+f.text.slice(0,28)});
  const source = field(bi('Source or citation','来源或引文')).createEl('input');
  source.value = origin; source.maxLength = 500;
  const text = field(bi('Confirmed text (clear to withdraw a selected finding)','确认的内容（清空可撤回所选结论）')).createEl('textarea');
  text.value = draft; text.maxLength = 3000;
  choice.onchange = () => {
    const f = choice.value ? p.findings[Number(choice.value)] : undefined;
    text.value = draft || f?.text || ''; source.value = origin || f?.source || '';
  };
  form.createEl('small',{text:bi('Only current findings are included. CLI permissions are independent.','仅当前结论参与后续请求。CLI 权限独立。')});
  const save = form.createEl('button',{text:bi('Confirm and save','确认并保存'),cls:'mod-cta'});
  save.onclick = async () => {
    const project = {root:root.value.trim(), conventions:rules.value.trim(), enabled:enabled.checked, findings:[...p.findings]};
    if (text.value.trim() || choice.value) project.findings.push({text:text.value.trim(),source:source.value.trim(),confirmed:Date.now(),...(choice.value ? {replaces:Number(choice.value)} : {})});
    if (!validProject(project) || (project.enabled && !(plugin.app.vault.getAbstractFileByPath(project.root) instanceof TFolder))) {
      new Notice(bi('Check the folder, source and limits (3,000 characters per finding, 12,000 active, 100 revisions).','请检查目录、来源与长度（每条 3000 字符，当前结论合计 12000，最多 100 个版本）。')); return;
    }
    save.disabled = true;
    try {
      projectScope(project,plugin.settings.agentWorkspaceFolders);
      await plugin.store.saveProject(id,project,old);
      modal.close(); after?.();
    } catch (error) { new Notice(errorMessage(error)); save.disabled = false; }
  };
  modal.open();
}
