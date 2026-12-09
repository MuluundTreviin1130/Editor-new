import {Dialect,LocalLinter,SuggestionKind} from './index.js';
import {slimBinary} from './slimBinary.js';
import {TECHNICAL_WORDS, applyRuleSet, deduplicateIssues} from './style_rules.mjs';

const linters = new Map();
function getLinter(dialectPref = 'en-GB') {
  const key = dialectPref === 'en-US' || dialectPref === 'us' ? 'en-US' : 'en-GB';
  if (!linters.has(key)) {
    linters.set(key, new LocalLinter({
      binary: slimBinary,
      dialect: key === 'en-US' ? Dialect.American : Dialect.British,
    }));
  }
  return linters.get(key);
}
const technicalWords=TECHNICAL_WORDS;

function maskBalancedCommand(source, names) {
  const mask = (t) => t.replace(/[^\n]/g, ' ');
  const re = new RegExp(`\\\\(?:${names.join('|')})\\*?`, 'g');
  let out = source;
  let m;
  while ((m = re.exec(out)) !== null) {
    let pos = m.index + m[0].length;
    let changed = false;
    while (pos < out.length) {
      let probe = pos;
      while (probe < out.length && (out[probe] === ' ' || out[probe] === '\t')) probe++;
      if (out[probe] === '[') {
        const endBr = out.indexOf(']', probe + 1);
        if (endBr >= 0) { pos = endBr + 1; changed = true; continue; }
        break;
      }
      if (out[probe] === '{') {
        let depth = 0, i = probe;
        for (; i < out.length; i++) {
          if (out[i] === '\\') { i++; continue; }
          if (out[i] === '{') depth++;
          else if (out[i] === '}') { depth--; if (depth === 0) { i++; break; } }
        }
        if (depth === 0) { pos = i; changed = true; continue; }
        break;
      }
      break;
    }
    if (changed) {
      out = out.slice(0, m.index) + mask(out.slice(m.index, pos)) + out.slice(pos);
      re.lastIndex = pos;
    }
  }
  return out;
}

export function proseForReview(source) {
  const mask=text=>text.replace(/[^\n]/g,' ');
  let cleaned = source
    .replace(/^[\s\S]*?\\begin\s*\{document\}/,mask)
    .replace(/\\begin\s*\{frontmatter\}[\s\S]*?(?=\\begin\s*\{abstract\}|\\end\s*\{frontmatter\})/g,mask)
    .replace(/\\(?:bibliography\s*\{|printbibliography\b|appendix\b|section\*?\s*\{\s*(?:supplementary (?:information|material)|supporting information)\s*\})[\s\S]*$/i,mask)
    .replace(/(^|[^\\\n])((?:\\\\)*)%[^\n]*/gm,(_match, prefix, escapes)=>prefix+escapes+mask(_match.slice(prefix.length+escapes.length)))
    .replace(/\\begin\s*\{((?:table|sidewaystable|longtable|tabularx|tabular|tabulary|equation|align|alignat|gather|multline|displaymath|math|verbatim)\*?)\}[\s\S]*?(?:\\end\s*\{\1\}|$)/g,mask)
    .replace(/\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$\$[\s\S]*?\$\$|(?<!\\)\$(?:\\.|[^$\\])*?(?<!\\)\$/g,mask);
  cleaned = maskBalancedCommand(cleaned, [
    'title','author','affiliation','affil','address','ead','cortext','corref','orcid','journal','date','thanks','fntext','nonumnote','tnoteref','tnotetext',
  ]);
  return cleaned
    .replace(/\\begin\s*\{[^{}]*\}(?:[ \t]*\[[^\]]*\])*/g,mask)
    .replace(/\\(?:[a-zA-Z]*cite[a-zA-Z]*|[a-zA-Z]*ref|label|url|input|includegraphics|bibliographystyle|end)\*?(?:\s*\[[^\]]*\])*\s*\{[^{}]*\}/g,mask)
    .replace(/\\(?:section|subsection|subsubsection|paragraph|caption)\*?(?:\s*\[[^\]]*\])+/g,mask)
    .replace(/\\(?:[a-zA-Z]+\*?|[^a-zA-Z\n])|[{}~]/g,mask);
}

function category(kind) {
  if(['Spelling','Typo'].includes(kind))return 'spelling';
  if(['Grammar','Agreement','Repetition','RepeatedWord'].includes(kind))return 'grammar';
  if(['Redundancy','Readability','Wordiness','Style','WordChoice'].includes(kind))return 'style';
  return null;
}

function isLikelyProperName(original, start, word) {
  if (!/^[A-ZÄÖÜ][a-zäöüßA-Z0-9-]{1,}$/.test(word)) return false;
  const before = original.slice(Math.max(0, start - 32), start);
  // Preceded by academic title or institutional phrase
  if (/(?:Prof\.|Dr\.|Ing\.|University of|Institute of|Department of|Faculty of|Technische Universität|Hochschule|FH|TU|ETH|RWTH)\s+(?:[A-ZÄÖÜ][a-zäöüß-]+\s+){0,2}$/.test(before)) {
    return true;
  }
  // Mid-sentence Title-Case proper noun (not after sentence punctuation or newline)
  if (/[a-zäöüß0-9,);]\s+$/.test(before) && !/[.!?:\n]\s*$/.test(before)) {
    return true;
  }
  return false;
}

export async function review(source, windowStart=0, windowEnd=source.length, onPartial=null, dialect='en-GB') {
  const prose=proseForReview(source).slice(windowStart,windowEnd);
  const original=source.slice(windowStart,windowEnd);
  if(typeof onPartial==='function'){
    const quick=applyRuleSet(prose, original, [], dialect)
      .map(issue=>({...issue,start:issue.start+windowStart,end:issue.end+windowStart}));
    onPartial(quick);
  }
  // Harper exposes JavaScript-compatible UTF-16 positions. Blanking
  // LaTeX in place keeps each diagnostic in the original source.
  const issues=[];
  try {
    const linter = getLinter(dialect);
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
            technicalWords.test(old) || /^[a-z]\.$/i.test(old) || isLikelyProperName(original, start, old)))continue;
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
  } catch {
    // Keep rule-based style and sentence-readability checks active even if WASM fails
  }
  return applyRuleSet(prose, original, issues, dialect)
    .map(issue=>({...issue,start:issue.start+windowStart,end:issue.end+windowStart}));
}

async function languageTool(source, windowStart, windowEnd, usePublic=false, dialect='en-GB'){
  const prose=proseForReview(source).slice(windowStart, Math.min(windowEnd, windowStart+10000));
  try{
    const response=await fetch('/authoring/languagetool',{method:'POST',headers:{'Content-Type':'application/json','X-Editor-Action':'languagetool'},body:JSON.stringify({text:prose,usePublic,language:dialect})});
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
    const {id,source,selection,languagetool,usePublic,dialect}=data;
    const targetDialect = dialect === 'en-US' ? 'en-US' : 'en-GB';
    try {
      let start=0,end=source.length;
      if(selection){
        const previous=source.lastIndexOf('\n\n',selection.start-1);
        const following=source.indexOf('\n\n',selection.end);
        start=Math.max(previous<0?0:previous+2,selection.start-240);
        end=Math.min(following<0?source.length:following,selection.end+240);
      }
      const issues=await review(source,start,end,!selection?(quick)=>{
        self.postMessage({id,selection:false,partial:true,issues:quick});
      }:null,targetDialect);
      if(languagetool && (usePublic || Date.now()>languageToolQuietUntil)){
        const extra=await languageTool(source,start,end,Boolean(usePublic),targetDialect);
        if(!extra)languageToolQuietUntil=Date.now()+60000;
        else for(const issue of extra){
          if(!issues.some(item=>item.start<issue.end && item.end>issue.start))issues.push(issue);
        }
      }
      const uniqueIssues=deduplicateIssues(issues);
      self.postMessage({id,selection:Boolean(selection),issues:uniqueIssues});
    } catch {self.postMessage({id,selection:Boolean(selection),error:true})}
  };
}
