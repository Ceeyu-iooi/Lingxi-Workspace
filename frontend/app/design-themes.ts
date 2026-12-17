import {themePresets} from '../../src/shared/theme-presets';
import {interfaceStyles} from '../../src/shared/interface-styles';
export const designThemes=themePresets;
export function themeGallery(){
  return '<div class="theme-gallery" data-carousel="themes" aria-label="主题套件">'+designThemes.map(theme=>{
    const p=theme.light;
    return '<article class="theme-study" style="--study-canvas:#ffffff;--study-surface:#f5f7fa;--study-ink:#17212b;--study-sidebar:'+p.sidebar+';--study-accent:'+p.accent+'"><div class="theme-study-canvas"><small>灵犀工作坊</small><div class="theme-study-layer"><span>本周计划</span><strong>08</strong><div><i></i><i></i><i></i></div></div><div class="theme-study-note">顶栏、侧栏与强调色预设</div></div><h3>'+theme.name+'</h3><p>'+theme.about+'</p><button type="button" class="onboarding-action secondary" data-design-preset="'+theme.id+'" aria-pressed="false">应用主题</button></article>';
  }).join('')+'</div>'+materialGallery();
}
function materialGallery(){
  return '<div class="material-gallery" role="list" aria-label="界面风格">'+interfaceStyles.map(style =>
    '<figure role="listitem" class="material-study" data-material-sample="'+style.id+'"><div class="material-study-board" aria-hidden="true"><div><i></i><i></i><i></i></div><b></b><b></b></div><figcaption><strong>'+style.label+'</strong><span>'+style.caption+'</span></figcaption></figure>'
  ).join('')+'</div>';
}
