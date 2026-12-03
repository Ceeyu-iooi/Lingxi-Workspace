/** Families contain concrete IDs only, including unclassified models. */
export function modelFamilies(models:string[]){
 const rules:[string,RegExp][]=[['GPT',/(?:^|[/:])(?:gpt(?:[-_.\s]|\d|$)|o[1-9](?:[-_.\s]|$)|chatgpt|codex)/i],['DeepSeek',/(?:^|[/:])deepseek(?:[-_.\s]|$)/i],['GLM',/(?:^|[/:])(?:glm|chatglm)(?:[-_.\s]|\d|$)/i],['Claude',/(?:^|[/:])claude/i]];
 const assigned=new Set<string>(),groups=rules.map(([label,pattern])=>({label,models:models.filter(m=>{if(assigned.has(m)||!pattern.test(m))return false;assigned.add(m);return true;})})).filter(g=>g.models.length);
 const other=models.filter(m=>!assigned.has(m));if(other.length)groups.push({label:'其他',models:other});return groups;
}
