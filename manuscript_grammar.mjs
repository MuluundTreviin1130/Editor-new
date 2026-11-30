import {Dialect,LocalLinter,SuggestionKind} from './index.js';
import {slimBinary} from './slimBinary.js';
import {TECHNICAL_WORDS, applyRuleSet} from './style_rules.mjs';

const linter=new LocalLinter({binary:slimBinary,dialect:Dialect.British});
const technicalWords=TECHNICAL_WORDS;

export function proseForReview(source) {
  const mask=text=>text.replace(/[^\n]/g,' ');
  return source
    .replace(/^[\s\S]*?\\begin\s*\{document\}/,mask)
    .replace(/\\(?:bibliography\s*\{|printbibliography\b|appendix\b|section\*?\s*\{\s*(?:supplementary (?:information|material)|supporting information)\s*\})[\s\S]*$/i,mask)
    .replace(/(^|[^\\\n])((?:\\\\)*)%[^\n]*/gm,(_match, prefix, escapes)=>prefix+escapes+mask(_match.slice(prefix.length+escapes.length)))
    .replace(/\\begin\s*\{((?:table|sidewaystable|longtable|tabularx|tabular|tabulary|equation|align|alignat|gather|multline|displaymath|math|verbatim)\*?)\}[\s\S]*?(?:\\end\s*\{\1\}|$)/g,mask)
    .replace(/\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$\$[\s\S]*?\$\$|(?<!\\)\$(?:\\.|[^$\\])*?(?<!\\)\$/g,mask)
    .replace(/\\begin\s*\{[^{}]*\}(?:[ \t]*\[[^\]]*\])*/g,mask)
    .replace(/\\(?:[a-zA-Z]*cite[a-zA-Z]*|[a-zA-Z]*ref|label|url|input|includegraphics|author|addressline|ead|date|journal|bibliographystyle|end)\*?(?:\s*\[[^\]]*\])*\s*\{[^{}]*\}/g,mask)
    .replace(/\\(?:section|subsection|subsubsection|paragraph|caption)\*?(?:\s*\[[^\]]*\])+/g,mask)
    .replace(/\\(?:[a-zA-Z]+\*?|[^a-zA-Z\n])|[{}~]/g,mask);
}

function category(kind) {
  if(['Spelling','Typo'].includes(kind))return 'spelling';
  if(['Grammar','Agreement','Repetition','RepeatedWord'].includes(kind))return 'grammar';
  if(['Redundancy','Readability','Wordiness','Style','WordChoice'].includes(kind))return 'style';
  return null;
}

export async function review(source, windowStart=0, windowEnd=source.length) {
  const prose=proseForReview(source).slice(windowStart,windowEnd);
  const original=source.slice(windowStart,windowEnd);
  // Harper exposes JavaScript-compatible UTF-16 positions. Blanking
  // LaTeX in place keeps each diagnostic in the original source.
  const issues=[];
  for(const lint of await linter.lint(prose,{language:'plaintext'})) {
    try {
      const type=category(lint.lint_kind());
      const message=lint.message();
      if(!type || !lint.suggestion_count() || /\bmass noun\b/i.test(message))continue;
      if(type==='style' && /\b(?:oxford|serial) comma\b/i.test(message))continue;
      const span=lint.span(), start=span.start, end=span.end;
      span.free();
      const old=original.slice(start,end);
      if(!old.trim() || old!==prose.slice(start,end))continue;
      if(type==='spelling' && (/^[A-Z][A-Z0-9-]{1,}$/.test(old) ||
          technicalWords.test(old) || /^[a-z]\.$/i.test(old)))continue;
      const suggestions=lint.suggestions();
      const replacements=suggestions.map(suggestion=>{
        const insert=suggestion.get_replacement_text();
        const text=suggestion.kind()===SuggestionKind.InsertAfter?old+insert:insert;
        suggestion.free();
        return text;
      }).filter(text=>text!==old && !/[\\{}$%&#_^]/.test(text) &&
        (type!=='style' || !/\b[A-Z][A-Z0-9-]{1,}\b/.test(old)));
      if(replacements.length)issues.push({start,end,type,message,replacements:[...new Set(replacements)].slice(0,4)});
    } finally {lint.free()}
  }
  return applyRuleSet(prose, original, issues)
    .map(issue=>({...issue,start:issue.start+windowStart,end:issue.end+windowStart}));
}

async function languageTool(source, windowStart, windowEnd, usePublic=false){
  const prose=proseForReview(source).slice(windowStart, Math.min(windowEnd, windowStart+10000));
  try{
    const response=await fetch('/authoring/languagetool',{method:'POST',headers:{'Content-Type':'application/json','X-Editor-Action':'languagetool'},body:JSON.stringify({text:prose,usePublic})});
    if(!response.ok)return null;
    const data=await response.json();
    if(!data.available)return null;
    const issues=[];
    for(const match of data.matches||[]){
      const start=Number(match.offset),end=start+Number(match.length);
      if(!Number.isInteger(start)||end<=start||prose.slice(start,end)!==source.slice(windowStart+start,windowStart+end))continue;
      const replacements=(match.replacements||[]).filter(text=>typeof text==='string'&&text!==prose.slice(start,end)).slice(0,3);
      if(!replacements.length)continue;
      issues.push({start:start+windowStart,end:end+windowStart,type:match.type||'style',message:match.message||'LanguageTool',replacements});
    }
    return issues;
  }catch{return null;}
}

if(typeof WorkerGlobalScope!=='undefined' && self instanceof WorkerGlobalScope) {
  let languageToolQuietUntil=0;
  self.onmessage=async({data})=>{
    const {id,source,selection,languagetool,usePublic}=data;
    try {
      let start=0,end=source.length;
      if(selection){
        const previous=source.lastIndexOf('\n\n',selection.start-1);
        const following=source.indexOf('\n\n',selection.end);
        start=Math.max(previous<0?0:previous+2,selection.start-240);
        end=Math.min(following<0?source.length:following,selection.end+240);
      }
      const issues=await review(source,start,end);
      if(languagetool && (usePublic || Date.now()>languageToolQuietUntil)){
        const extra=await languageTool(source,start,end,Boolean(usePublic));
        if(!extra)languageToolQuietUntil=Date.now()+60000;
        else for(const issue of extra){
          if(!issues.some(item=>item.start<issue.end && item.end>issue.start))issues.push(issue);
        }
        issues.sort((a,b)=>a.start-b.start);
      }
      self.postMessage({id,selection:Boolean(selection),issues});
    } catch {self.postMessage({id,selection:Boolean(selection),error:true})}
  };
}
