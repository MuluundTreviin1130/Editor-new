import {request} from './authoring.mjs';
import * as tex from './latexsource.mjs';

export const escapeText = value => value.replace(/[\\~^#$%&_{}–—\u00a0\u2009]/g,
  ch => ({'\\':'\\textbackslash{}','~':'\\textasciitilde{}','^':'\\textasciicircum{}',
    '–':'--','—':'---','\u00a0':'~','\u2009':'\\,'})[ch] || '\\'+ch);
const styleCommands='emph|textit|textbf|underline|sout|hl|textsubscript|textsuperscript|textsf|texttt|textrm|textsc';
const sizes='footnotesize|small|normalsize|large|Large|LARGE|huge|Huge';
const sizeNameRe=new RegExp('^(?:'+sizes+')$');
const inlineStyle=new RegExp('^\\\\('+styleCommands+')\\{([^\\\\{}$]*)\\}$');
const sizeStyle=new RegExp('^\\{\\\\('+sizes+')\\s+([\\s\\S]*)\\}$');
const pointSize=/^\{\\fontsize\{(\d+(?:\.\d+)?)(?:pt)?\}\{(\d+(?:\.\d+)?)(?:pt)?\}\\selectfont\s+([\s\S]*)\}$/;
function colorFormat(raw){
  const m=/^\\textcolor(?:\[HTML\])?\{([#A-Za-z0-9]+)\}\{([^\\{}$]*)\}$/.exec(raw);
  if(!m)return null;
  const col=/^[0-9a-f]{6}$/i.test(m[1])?'#'+m[1]:m[1];
  return {1:'color:'+col,2:m[2]};
}
function bgFormat(raw){
  const m=/^\\colorbox(?:\[HTML\])?\{([#A-Za-z0-9]+)\}\{([^\\{}$]*)\}$/.exec(raw);
  if(!m)return null;
  const col=/^[0-9a-f]{6}$/i.test(m[1])?'#'+m[1]:m[1];
  return {1:'bg:'+col,2:m[2]};
}
function hrefFormat(raw){
  const m=/^\\href\{([^{}]*)\}\{([^\\{}$]*)\}$/.exec(raw);
  if(!m)return null;
  return {1:'href:'+m[1],2:m[2]};
}
function simpleFormat(run){
  if(run[0]!=='token')return null;
  return inlineStyle.exec(run[1])||colorFormat(run[1])||bgFormat(run[1])||hrefFormat(run[1])||pointFormat(run[1])||familyFormat(run[1])||sizeStyle.exec(run[1]);
}
const cssFamily={ptm:'"Times New Roman",Times,serif',phv:'Arial,Helvetica,sans-serif',ppl:'Palatino,"Palatino Linotype",serif',pbk:'Bookman,"Bookman Old Style",serif',bch:'Charter,serif',pcr:'"Courier New",Courier,monospace',cmr:'"Computer Modern",serif',cmss:'"Latin Modern Sans",sans-serif'};
function familyFormat(raw){
  const match=/^\{\\fontfamily\{([a-z0-9]+)\}\\selectfont\s+([\s\S]*)\}$/.exec(raw);
  if(!match)return null;
  return {1:'family:'+match[1],2:match[2]};
}
function pointFormat(raw){
  const match=pointSize.exec(raw);
  if(!match)return null;
  return {1:'fontsize:'+match[1],2:match[3]};
}
const formatPrefix=raw=>{
  if(raw.startsWith('{'))return raw.indexOf(' ')+1;
  if(/^\\(?:textcolor|colorbox|href)\b/.test(raw)){
    const firstClose=raw.indexOf('}');
    const secondOpen=firstClose>=0?raw.indexOf('{',firstClose):raw.lastIndexOf('{');
    return secondOpen>=0?secondOpen+1:raw.indexOf('{')+1;
  }
  return raw.indexOf('{')+1;
};
const styled=(name,value)=>name.startsWith('fontsize:')
  ?'{\\fontsize{'+name.slice(9)+'}{'+Math.round(Number(name.slice(9))*12)/10+'}\\selectfont '+value+'}'
  :name.startsWith('family:')
  ?'{\\fontfamily{'+name.slice(7)+'}\\selectfont '+value+'}'
  :name.startsWith('color:')
  ?(name.slice(6).startsWith('#')?'\\textcolor[HTML]{'+name.slice(7).toUpperCase()+'}{'+value+'}':'\\textcolor{'+name.slice(6)+'}{'+value+'}')
  :name.startsWith('bg:')
  ?(name.slice(3).startsWith('#')?'\\colorbox[HTML]{'+name.slice(4).toUpperCase()+'}{'+value+'}':'\\colorbox{'+name.slice(3)+'}{'+value+'}')
  :name.startsWith('href:')
  ?'\\href{'+name.slice(5)+'}{'+value+'}'
  :sizeNameRe.test(name)?'{\\'+name+' '+value+'}':'\\'+name+'{'+value+'}';
const MATH_LETTERS={
  alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',varepsilon:'ε',zeta:'ζ',eta:'η',theta:'θ',vartheta:'ϑ',
  iota:'ι',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',pi:'π',varpi:'ϖ',rho:'ρ',varrho:'ϱ',sigma:'σ',varsigma:'ς',
  tau:'τ',upsilon:'υ',phi:'φ',varphi:'φ',chi:'χ',psi:'ψ',omega:'ω',
  Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',Xi:'Ξ',Pi:'Π',Sigma:'Σ',Upsilon:'Υ',Phi:'Φ',Psi:'Ψ',Omega:'Ω',
  ell:'ℓ',hbar:'ℏ',Re:'ℜ',Im:'ℑ',wp:'℘',aleph:'ℵ',
  cdot:'·',times:'×',div:'÷',ast:'∗',star:'⋆',circ:'∘',bullet:'•',oplus:'⊕',otimes:'⊗',
  le:'≤',leq:'≤',ge:'≥',geq:'≥',ll:'≪',gg:'≫',pm:'±',mp:'∓',infty:'∞',
  approx:'≈',sim:'∼',simeq:'≃',cong:'≅',ne:'≠',neq:'≠',equiv:'≡',propto:'∝',
  in:'∈',notin:'∉',ni:'∋',subset:'⊂',subseteq:'⊆',supset:'⊃',supseteq:'⊇',cup:'∪',cap:'∩',setminus:'∖',emptyset:'∅',varnothing:'∅',
  forall:'∀',exists:'∃',neg:'¬',lnot:'¬',land:'∧',lor:'∨',wedge:'∧',vee:'∨',
  partial:'∂',nabla:'∇',sum:'∑',int:'∫',iint:'∬',iiint:'∭',oint:'∮',prod:'∏',coprod:'∐',
  to:'→',rightarrow:'→',leftarrow:'←',leftrightarrow:'↔',Rightarrow:'⇒',Leftarrow:'⇐',Leftrightarrow:'⇔',mapsto:'↦',
  dots:'…',ldots:'…',cdots:'⋯',vdots:'⋮',ddots:'⋱',
  arg:'arg',min:'min',max:'max',sup:'sup',inf:'inf',lim:'lim',limsup:'lim sup',liminf:'lim inf',
  log:'log',ln:'ln',exp:'exp',sin:'sin',cos:'cos',tan:'tan',cot:'cot',sec:'sec',csc:'csc',
  arcsin:'arcsin',arccos:'arccos',arctan:'arctan',sinh:'sinh',cosh:'cosh',tanh:'tanh',
  det:'det',dim:'dim',deg:'deg',gcd:'gcd',ker:'ker',Pr:'Pr',
  quad:'\u2001',qquad:'\u2001\u2001',',':'\u2009',';':'\u2005',':':'\u2005','!':'',' ':'\u00a0',
  '{':'{','}':'}','%':'%','&':'&','_':'_','#':'#','$':'$',
};
export function renderTex(input){
  let source=String(input||'').trim();
  const ensure=/^\\ensuremath\{([\s\S]*)\}$/.exec(source);
  if(ensure)source=ensure[1].trim();
  source=source
    .replace(/^\$\$|^\$|^\\\[|^\\\(|\\\]$|\\\)$|\$\$?$/g,'')
    .replace(/\\label\{[^{}]*\}/g,'')
    .replace(/\\(?:nonumber|notag)\b/g,'')
    .replace(/\\tag\*?\{[^{}]*\}/g,'')
    .replace(/(^|[^\\])&/g,'$1 ')
    .trim();
  let i=0;
  const text=value=>document.createTextNode(value);
  function parseGroup(){
    while(source[i]===' '&&source[i+1]==='{')i++;
    if(source[i]!=='{')return parseItem();
    i++;
    const frag=document.createDocumentFragment();
    while(i<source.length&&source[i]!=='}')frag.append(parseItem());
    if(source[i]==='}')i++;
    return frag;
  }
  function parseAtom(){
    if(i>=source.length)return text('');
    if(source[i]==='_'||source[i]==='^')return text('');
    if(source[i]==='{')return parseGroup();
    if(source[i]==='\\'){
      const command=/^\\([A-Za-z]+|.)/.exec(source.slice(i));
      const name=command?command[1]:'';
      i+=command?command[0].length:1;
      if(name==='displaystyle'||name==='textstyle'||name==='scriptstyle'||name==='scriptscriptstyle'||name==='limits'||name==='nolimits')return text('');
      if(name==='frac'||name==='dfrac'||name==='tfrac'){
        const box=document.createElement('span');box.className='m-frac';
        const num=document.createElement('span');num.className='m-num';num.append(parseGroup());
        const den=document.createElement('span');den.className='m-den';den.append(parseGroup());
        box.append(num,den);return box;
      }
      if(name==='sqrt'){
        if(source[i]==='['){const end=source.indexOf(']',i+1);if(end>i)i=end+1;}
        const box=document.createElement('span');box.className='m-sqrt';
        box.append(text('√'),parseGroup());return box;
      }
      if(name==='bar'||name==='overline'){
        const box=document.createElement('span');box.className='m-bar';box.append(parseGroup());return box;
      }
      if(name==='hat'||name==='widehat'){
        const box=document.createElement('span');box.className='m-accent';box.append(parseGroup(),text('\u0302'));return box;
      }
      if(name==='tilde'||name==='widetilde'){
        const box=document.createElement('span');box.className='m-accent';box.append(parseGroup(),text('\u0303'));return box;
      }
      if(name==='mathcal'||name==='mathscr'){
        const box=document.createElement('span');box.className='m-cal';box.append(parseGroup());return box;
      }
      if(name==='mathbf'||name==='boldsymbol'||name==='bm'){
        const box=document.createElement('strong');box.append(parseGroup());return box;
      }
      if(name==='mathbb'){
        const box=document.createElement('span');box.className='m-bb';box.append(parseGroup());return box;
      }
      if(name==='mathrm'||name==='text'||name==='textrm'||name==='textsf'||name==='operatorname'){
        const box=document.createElement('span');box.className='m-rm';box.append(parseGroup());return box;
      }
      if(name==='mathit'||name==='emph'||name==='textit')return parseGroup();
      if(name==='ensuremath')return parseGroup();
      if(name==='left'||name==='right'||name==='big'||name==='Big'||name==='bigg'||name==='Bigg'||name==='bigl'||name==='bigr'||name==='Bigl'||name==='Bigr'){
        while(source[i]===' ')i++;
        let delim=source[i]||'';
        if(delim==='\\'){const next=/^\\([{}.|])/.exec(source.slice(i));delim=next?next[1]:'';i+=next?next[0].length:1;}
        else if(delim)i++;
        return text(delim==='.'?'':delim);
      }
      if(Object.prototype.hasOwnProperty.call(MATH_LETTERS,name))return text(MATH_LETTERS[name]);
      return text(name.length===1?name:'');
    }
    const char=source[i++];
    if(char==='~')return text('\u00a0');
    return text(char===' '?'\u00a0':char);
  }
  function parseItem(){
    let node=parseAtom();
    while(source[i]==='_'||source[i]==='^'){
      const below=source[i++]==='_';
      const script=parseGroup();
      const wrap=document.createElement('span');wrap.className='m-script';
      const base=document.createElement('span');base.append(node);
      const mark=document.createElement('span');mark.className=below?'m-sub':'m-sup';mark.append(script);
      wrap.append(base,mark);node=wrap;
    }
    return node;
  }
  const frag=document.createDocumentFragment();
  while(i<source.length)frag.append(parseItem());
  return frag;
}
const appearance={
  emph:{fontStyle:'italic'},textit:{fontStyle:'italic'},textbf:{fontWeight:'bold'},
  underline:{textDecoration:'underline'},sout:{textDecoration:'line-through'},
  hl:{backgroundColor:'#fff380',padding:'0 2px',borderRadius:'2px'},
  textsubscript:{verticalAlign:'sub',fontSize:'0.78em'},
  textsuperscript:{verticalAlign:'super',fontSize:'0.78em'},
  textsc:{fontVariant:'small-caps'},
  textrm:{fontFamily:'Georgia,serif'},textsf:{fontFamily:'Segoe UI,sans-serif'},
  texttt:{fontFamily:'Consolas,monospace'},footnotesize:{fontSize:'0.80em'},small:{fontSize:'0.90em'},
  normalsize:{fontSize:'1em'},large:{fontSize:'1.17em'},Large:{fontSize:'1.38em'},
  LARGE:{fontSize:'1.62em'},huge:{fontSize:'1.84em'},Huge:{fontSize:'2.1em'},
};

function paintTableBorders(table, source){
  if(!table)return;
  const paint=tex.tablePaint(source);
  if(paint&&paint.rows===table.rows.length){
    // Lines come from the LaTeX source: rules between rows, bars from the column specification.
    [...table.rows].forEach((row,index)=>{
      let column=0;
      [...row.cells].forEach(cell=>{
        const span=cell.colSpan||1;
        let edges='';
        if(paint.rules[index])edges+='t';
        if(paint.rules[index+1])edges+='b';
        if(paint.bars[column])edges+='l';
        if(paint.bars[column+span])edges+='r';
        cell.dataset.b=edges;cell.dataset.col=column;
        column+=span;
      });
    });
    return;
  }
  const rows=[...table.rows];
  const ruled=source.includes('\\hline')||/\{[^}]*\|/.test(source);
  rows.forEach((row,index)=>{
    [...row.cells].forEach((cell,column)=>{
      let edges='';
      if(!ruled){
        if(index===0)edges+='tb';
        else if(index===rows.length-1)edges+='b';
      }else{
        if(index===0 && source.includes('\\hline'))edges+='t';
        if(/\\hline/.test(source.split('\\\\')[index+1]||''))edges+='b';
        if(source.includes('|')){if(column===0)edges+='l';edges+='r';}
      }
      cell.dataset.b=edges;
    });
  });
}
function tableToLatex(table, previous=''){
  const rows=[...table.rows];
  const columns=Math.max(...rows.map(row=>row.cells.length),1);
  const barChar=table.dataset.weight==='thick'?'||':'|';
  let spec=rows.some(row=>(row.cells[0]?.dataset.b||'').includes('l'))?barChar:'';
  for(let column=0;column<columns;column++){
    spec+='l';
    const bar=rows.some(row=>{
      const cell=row.cells[column],next=row.cells[column+1];
      return (cell?.dataset.b||'').includes('r')||(next?.dataset.b||'').includes('l');
    });
    if(bar)spec+=barChar;
  }
  let captionText=(table.dataset.caption??(table.querySelector('caption')?.innerText||'')).replace(/^Table\s+\d+:\s*/,'').trim();
  if(captionText==='Beschriftung anklicken')captionText='';
  const align=table.dataset.align||'center', cap=table.dataset.cap||'center';
  const place={left:'\\raggedright',center:'\\centering',right:'\\raggedleft'}[align]||'\\centering';
  const lines=[];
  rows.forEach(row=>{
    const edges=[...row.cells].map(cell=>cell.dataset.b||'').join('');
    const ruleTop=table.dataset.weight==='thick'?'\\hline\\hline':'\\hline';
    if(edges.includes('t')&&lines.at(-1)!=='\\hline'&&lines.at(-1)!=='\\hline\\hline')lines.push(ruleTop);
    lines.push([...row.cells].map(cell=>escapeText(cell.innerText.replace(/\s+/g,' ').trim())).join(' & ')+' \\\\');
    const rule=table.dataset.weight==='thick'?'\\hline\\hline':'\\hline';
    if(edges.includes('b')&&lines.at(-1)!=='\\hline'&&lines.at(-1)!=='\\hline\\hline')lines.push(rule);
  });
  const label=(previous.match(/\\label\{[^}]+\}/)||[''])[0];
  const body=captionText?'\\caption{'+escapeText(captionText)+'}':'';
  const caption=!body?'':cap==='left'?'\\begin{minipage}{\\linewidth}\n\\raggedright\n'+body+'\n\\end{minipage}\n'
    :cap==='right'?'\\begin{minipage}{\\linewidth}\n\\raggedleft\n'+body+'\n\\end{minipage}\n':body+'\n';
  return '\\begin{table}[!htbp]\n% align:'+align+' cap:'+cap+' weight:'+(table.dataset.weight||'thin')+'\n'+caption+place+'\n'+(label?label+'\n':'')
    +'\\begin{tabular}{'+spec+'}\n'+lines.join('\n')+'\n\\end{tabular}\n\\end{table}\n';
}
function objectFragment(html){
  const template=document.createElement('template');template.innerHTML=html;
  const tags=new Set(('p span div table thead tbody tfoot tr th td caption colgroup col strong em i b sub sup br figure figcaption img '+
    'math semantics mrow mi mn mo mtext mspace msup msub msubsup mfrac msqrt mroot munder mover munderover mtable mtr mtd mfenced mstyle mpadded').split(' '));
  function copy(node){
    if(node.nodeType===Node.TEXT_NODE)return document.createTextNode(node.data);
    const name=node.localName;
    if(!tags.has(name))return document.createDocumentFragment();
    const out=node.namespaceURI==='http://www.w3.org/1998/Math/MathML'?
      document.createElementNS(node.namespaceURI,name):document.createElement(name);
    if(name==='img'){
      const src=node.getAttribute('src')||'';
      if(!src.startsWith('/project/image?')&&!/^\/p\/[a-f0-9-]{36}\/image\/[0-9]+\/$/.test(src))return document.createDocumentFragment();
      out.src=src;out.alt=node.getAttribute('alt')||'';out.loading='lazy';
    }
    if(name==='td'||name==='th')for(const attr of ['colspan','rowspan']){
      const value=Number(node.getAttribute(attr));if(value>1&&value<100)out.setAttribute(attr,String(value));
    }
    out.append(...Array.from(node.childNodes,copy));return out;
  }
  const fragment=document.createDocumentFragment();fragment.append(...Array.from(template.content.childNodes,copy));return fragment;
}

// Preserve the original source characters in unedited portions of a text run.
function editRun(before,after) {
  let left=0,right=0;
  while(left<Math.min(before.length,after.length)&&before[left]===after[left])left++;
  while(right<Math.min(before.length,after.length)-left && before.at(-1-right)===after.at(-1-right))right++;
  return before.slice(0,left)+escapeText(after.slice(left,after.length-right))+before.slice(before.length-right);
}

export function installShared({editor,save,hint,selectLine,onSelect,onCitation,projectRequest=request,desktop=true,canEdit=true}) {
  const pane=document.getElementById('word-prose');
  const texLink=document.getElementById('switch-to-tex'),word=document.getElementById('switch-to-word');
  const native=document.getElementById('open-native');
  let mode=false,ticket=0,layout=[],rendered='',ownInput=false,linked=false,pending=false,paragraphStyles={};
  const paragraphFamilies={serif:'Georgia,serif',sans:'Segoe UI,sans-serif',mono:'Consolas,monospace'};
  const nativeKey=()=> 'manuscript:desktop:'+document.getElementById('filepath').textContent;
  function wasOpened() {try{return sessionStorage.getItem(nativeKey())==='open';}catch{return linked;}}
  function setLinked(value){linked=value;try{if(value)sessionStorage.setItem(nativeKey(),'open');else sessionStorage.removeItem(nativeKey());}catch{}}

  function switchAddress() {
    const url=new URL(location.href);
    if(mode)url.searchParams.set('mode','word');else url.searchParams.delete('mode');
    history.replaceState(null,'',url);
  }
  const sourceRuns=new WeakMap();
  const undo=[],redo=[];
  let inputRow,inputType,historyQueue=Promise.resolve(),savedSelection,selectedObject=-1;
  const asElement=node=>node?.nodeType===Node.ELEMENT_NODE?node:node?.parentElement;
  const rowOf=node=>asElement(node)?.closest('[data-editable-row]');
  const runText=(run,value)=>{
    if(value===run[2])return run[1];
    const fmt=simpleFormat(run);
    if(fmt)return value?styled(fmt[1],editRun(fmt[2],value)):'';
    return run[1]===run[2]?editRun(run[1],value):escapeText(value);
  };
  function readRow(row,remember=false){
    const runs=[];
    for(const node of row.childNodes){
      const prior=sourceRuns.get(node),content=node.textContent;
      if(node.nodeName==='BR'||node.classList?.contains('heading-number')||node.classList?.contains('item-mark')||node.classList?.contains('track-del')||node.classList?.contains('abbr-hint')||node.classList?.contains('comment-bubble')||node.classList?.contains('shell-del'))continue;
      if(node.classList?.contains('empty-paragraph')){
        const typed=(content||'').replace(/\u200b/g,'').replace(/\u00a0/g,' ');
        // An empty list item must stay an empty \\item body. \\mbox{} would swallow the first typed word.
        const item=typed?['text',escapeText(typed),typed]:(row.classList.contains('word-item')?['text','','']:['token','\\mbox{}','']);
        runs.push({node,item});
        if(remember)sourceRuns.set(node,item);
        continue;
      }
      const value=prior?.[2].includes('\u00a0')?content:content.replace(/\u00a0/g,' ');
      const item=prior?.[0]==='token'&&!simpleFormat(prior)?prior:
        [prior?.[0]||'text',prior?runText(prior,value):escapeText(value),value];
      runs.push({node,item});
      if(remember)sourceRuns.set(node,item);
    }
    return runs;
  }
  function caret(node,offset){
    const row=rowOf(node);
    const block=row&&layout[Number(row.dataset.block)];
    if(!block||!pane.contains(row))return null;
    const runs=readRow(row);
    if(node===row){
      return block.start+runs.filter(run=>Array.prototype.indexOf.call(row.childNodes,run.node)<offset)
        .reduce((sum,run)=>sum+run.item[1].length,0);
    }
    let start=block.start;
    for(const {node:part,item} of runs){
      const [kind,raw,display]=item;
      if(part===node||part.contains(node)){
        if(kind==='token'&&!simpleFormat(item))return start+(offset?raw.length:0);
        const range=document.createRange();
        range.selectNodeContents(part);
        try{range.setEnd(node,offset);}catch{return null;}
        const prefix=range.toString();
        const format=simpleFormat(item);
        return start+(format?formatPrefix(raw):0)+
          (raw===display?prefix.length:escapeText(prefix).length);
      }
      start+=raw.length;
    }
    return null;
  }
  // `announce` is false when a tool only asks where the selection is. The listener behind
  // onSelect asks exactly that, so announcing there would call it again without end.
  function selection(announce=true){
    if(!mode)return;
    const s=getSelection();
    if(!s?.rangeCount)return;
    const r=s.getRangeAt(0),start=caret(r.startContainer,r.startOffset),end=caret(r.endContainer,r.endOffset);
    if(start==null||end==null)return;
    savedSelection={start,end,source:editor.value};
    editor.setSelectionRange(start,end);
    if(start!==end&&announce)onSelect?.(r.getBoundingClientRect());
  }
  document.addEventListener('selectionchange',()=>selection());

  function updateSource(text,start,end,group){
    const before=editor.value;
    const now=performance.now(),previous=undo.at(-1);
    if(group&&previous?.group===group&&previous.after===before&&now-previous.time<750){
      previous.after=before.slice(0,start)+text+before.slice(end);
      previous.time=now;
    }else{
      undo.push({before,after:before.slice(0,start)+text+before.slice(end),start,group,time:now});
      if(undo.length>50)undo.shift();
    }
    redo.length=0;
    ownInput=true;
    try{
      editor.setRangeText(text,start,end,'end');
      rendered=editor.value;
      editor.dispatchEvent(new Event('input',{bubbles:true}));
    }finally{ownInput=false;}
  }
  function acceptRow(row){
    if(editor.value!==rendered){refresh();return;}
    const index=Number(row.dataset.block),block=layout[index];
    if(!block)return;
    const runs=readRow(row,true).map(part=>part.item);
    const text=runs.map(run=>run[1]).join('');
    const end=block.end,delta=text.length-(end-block.start);
    block.runs=runs;block.end+=delta;
    for(const later of layout.slice(index+1)){later.start+=delta;later.end+=delta;}
    if(text!==rendered.slice(block.start,end))
      updateSource(text,block.start,end,inputType==='insertText'?block:null);
  }
  function toSource(block){setMode(false).then(ok=>{if(ok)selectLine(block.start,block.end);});}

  // Source offsets remain authoritative. Rebuild only the affected prose rows
  // for structural edits so typing, cursor movement and scrolling stay local.
  function splitAt(block,offset){
    let remaining=offset-block.start;
    const head=[],tail=[];
    for(const run of block.runs){
      const [kind,raw,display]=run;
      if(remaining>=raw.length)head.push(run);
      else if(remaining<=0)tail.push(run);
      else if(kind==='text'){
        const length=displayOffset(raw,display,remaining);
        head.push(['text',raw.slice(0,remaining),display.slice(0,length)]);
        tail.push(['text',raw.slice(remaining),display.slice(length)]);
      }else{
        const fmt=simpleFormat(run);
        if(!fmt)throw new Error('Bitte das Zitat oder die Formel vollständig markieren.');
        const visibleOffset=Math.max(0,Math.min(fmt[2].length,remaining-formatPrefix(raw)));
        for(const [list,value] of [[head,fmt[2].slice(0,visibleOffset)],[tail,fmt[2].slice(visibleOffset)]]){
          if(value)list.push(['token',styled(fmt[1],value),value]);
        }
      }
      remaining-=raw.length;
    }
    return [head,tail];
  }
  function currentSelection(){
    if(!mode)return null;
    selection(false);
    return savedSelection?.source===editor.value?savedSelection:null;
  }
  async function editMarkup(target, edit){
    if(!canEdit)return false;
    if(!target||target.source!==editor.value){
      hint('Bitte setze den Cursor in der Word-Ansicht erneut an die gewünschte Stelle.');
      return false;
    }
    const {start,end,text,position=start,selectionEnd=position}=edit;
    if(start<0||end>editor.value.length||text===editor.value.slice(start,end))return false;
    updateSource(text,start,end);
    await refresh();
    focusRange(position,selectionEnd,false);
    return true;
  }
  // Replace the whole source by `next`, but hand over only the part that differs.
  function patchSource(next,position){
    const now=editor.value;
    if(next===now)return Promise.resolve(false);
    let start=0;
    const limit=Math.min(now.length,next.length);
    while(start<limit&&now[start]===next[start])start++;
    let tail=0;
    while(tail<limit-start&&now[now.length-1-tail]===next[next.length-1-tail])tail++;
    return editMarkup({source:now},{start,end:now.length-tail,text:next.slice(start,next.length-tail),position:position??start});
  }
  function restyleList(style){
    const target=currentSelection();
    const block=target&&activeBlock(target);
    if(block?.kind!=='item')return false;
    const next=tex.listRestyle(editor.value,block.start,style);
    if(next==null){hint('Ein Abkürzungsverzeichnis hat feste Einträge und kein Listenzeichen.');return true;}
    const list=tex.listAt(next,block.start);
    patchSource(next,list?.marks[Math.max(0,tex.listAt(editor.value,block.start).index)]?.start);
    return true;
  }
  function activeBlock(target){
    return target&&layout.find(block=>block.start<=target.start&&block.end>=target.start&&block.kind!=='label'&&block.kind!=='object');
  }
  function applyStyle(name,target=currentSelection()){
    const block=activeBlock(target);
    if(!block||target.end>block.end||target.start===target.end){
      hint('Markiere den Text in einem Absatz, um ihn zu formatieren.');
      return;
    }
    const {start,end,source}=target;
    let at=block.start;
    const changes=[];
    for(const run of block.runs){
      const [kind,raw]=run,last=at+raw.length;
      const from=Math.max(start,at),to=Math.min(end,last);
      if(to>from&&kind==='text'){
        changes.push({from,to,value:styled(name,source.slice(from,to))});
      }else if(to>from){
        const fmt=simpleFormat(run);
        const full=fmt&&from<=at+formatPrefix(raw)&&to>=last-1;
        if(full){
          const isSize=s=>String(s||'').startsWith('fontsize:')||sizeNameRe.test(String(s||''));
          const isFam=s=>String(s||'').startsWith('family:');
          const isCol=s=>String(s||'').startsWith('color:');
          const isBg=s=>String(s||'').startsWith('bg:');
          const isHref=s=>String(s||'').startsWith('href:');
          const replaceInner=(isSize(name)&&isSize(fmt[1]))||(isFam(name)&&isFam(fmt[1]))||(isCol(name)&&isCol(fmt[1]))||(isBg(name)&&isBg(fmt[1]))||(isHref(name)&&isHref(fmt[1]));
          const value=(fmt[1]===name||(name==='color:none'&&isCol(fmt[1]))||(name==='bg:none'&&isBg(fmt[1])))?fmt[2]:replaceInner?styled(name,fmt[2]):styled(name,raw);
          changes.push({from:at,to:last,value});
        }
      }
      at=last;
    }
    if(!changes.length)return;
    const first=changes[0].from,last=changes.at(-1).to;
    let result='',cursor=first;
    for(const {from,to,value} of changes){result+=source.slice(cursor,from)+value;cursor=to;}
    return editMarkup(target,{start:first,end:last,text:result,position:first,selectionEnd:first+result.length});
  }
  function applyBlockStyle(name,target=currentSelection()){
    if(!target)return;
    const block=activeBlock(target);
    if(!block||block.kind==='title')return;
    const source=target.source;
    if(block.kind!=='prose'){
      const head=source.slice(Math.max(0,block.start-160),block.start);
      const match=head.match(/\\(section|subsection|subsubsection|paragraph)\*?(?:\[[^\]]*\])?\s*\{$/);
      if(!match||source[block.end]!=='}')return;
      if(match[1]===name&&!match[0].includes('*'))return;
      const text=(name==='prose'?source.slice(block.start,block.end):'\\'+name+'{'+source.slice(block.start,block.end)+'}');
      return editMarkup(target,{start:block.start-match[0].length,end:block.end+1,text});
    }
    if(block.kind===name)return;
    const selStart=Math.max(target.start,block.start),selEnd=Math.min(target.end,block.end);
    if(name!=='prose'&&selEnd>selStart&&(selStart>block.start||selEnd<block.end)){
      const before=source.slice(block.start,selStart).trim(),mid=source.slice(selStart,selEnd).trim(),after=source.slice(selEnd,block.end).trim();
      if(!mid)return;
      const parts=[];
      if(before)parts.push(before);
      parts.push('\\'+name+'{'+mid+'}');
      if(after)parts.push(after);
      return editMarkup(target,{start:block.start,end:block.end,text:parts.join('\n\n')});
    }
    const inner=source.slice(block.start,block.end);
    const text=name==='prose'?inner:'\\'+name+'{'+inner+'}';
    return editMarkup(target,{start:block.start,end:block.end,text,position:block.start+(name==='prose'?0:name.length+2)});
  }
  function insertStructure(text,target=currentSelection(),replaceBlock=false){
    const block=activeBlock(target);
    if(!block){
      hint('Setze den Cursor an die gewünschte Stelle im Manuskript.');
      return;
    }
    if(replaceBlock){
      const start=target.start===target.end?block.start:target.start;
      const end=target.start===target.end?block.end:target.end;
      if(block.kind!=='prose')return hint('Aufzählungen gehören in den Fließtext.');
      const next=layout.find(entry=>entry.start<=end&&entry.end>=end);
      if(next?.kind!=='prose'||
        layout.some(entry=>entry.start>start&&entry.end<end&&entry.kind!=='prose')||
        /\n[ \t]*\\(?:end|begin|bibliography|label)\b/.test(target.source.slice(start,end))){
        return hint('Markiere nur die Absätze, die zur Liste gehören.');
      }
      const items=target.source.slice(start,end).trim().split(/\n\s*\n/);
      const content='\\begin{'+text+'}\n'+items.map(item=>'\\item '+(item.trim()==='\\mbox{}'?'':item)).join('\n')+'\n\\end{'+text+'}';
      const lead=/\n\s*$/.test(target.source.slice(0,start))||start===block.start?'':'\n\n';
      const trail=end<next.end?'\n\n':'';
      return editMarkup(target,{start,end,text:lead+content+trail,position:start+lead.length+('\\begin{'+text+'}\n\\item ').length});
    }
    const at=block.end+(block.kind==='prose'?0:1);
    if(text.includes('\\includegraphics')&&!/\\usepackage(?:\[[^\]]*\])?\{[^}]*\bgraphicx\b[^}]*\}/.test(target.source)){
      const i=target.source.indexOf('\\begin{document}');
      if(i>=0&&i<at){
        const use='\\usepackage{graphicx}\n';
        const revised=target.source.slice(0,i)+use+target.source.slice(i,at)+'\n\n'+text+'\n\n'+target.source.slice(at);
        return editMarkup(target,{start:0,end:target.source.length,text:revised,position:at+use.length});
      }
    }
    return editMarkup(target,{start:at,end:at,text:'\n\n'+text+'\n\n',position:block.end});
  }
  function displayOffset(raw,display,offset){
    if(raw===display)return offset;
    let consumed=0,visible=0;
    for(const character of display){
      consumed+=escapeText(character).length;
      if(consumed>offset)break;
      visible+=character.length;
    }
    return visible;
  }
  function replaceRange(range,parts){
    if(editor.value!==rendered)return false;
    const firstRow=rowOf(range.startContainer),lastRow=rowOf(range.endContainer);
    if(!firstRow||!lastRow)return false;
    const first=Number(firstRow.dataset.block),last=Number(lastRow.dataset.block);
    const involved=layout.slice(first,last+1);
    if((parts.length>1||first!==last)&&involved.some(block=>block.kind!=='prose')){
      hint('Bitte Überschriften und eingebettete Elemente einzeln bearbeiten.');
      return false;
    }
    const start=caret(range.startContainer,range.startOffset),end=caret(range.endContainer,range.endOffset);
    if(start==null||end==null)return false;
    for(let i=1;i<involved.length;i++){
      if(/\S/.test(rendered.slice(involved[i-1].end,involved[i].start))){
        hint('Zwischen diesen Absätzen liegt ein LaTeX-Strukturelement.');
        return false;
      }
    }
    let head,tail;
    try{
      [head]=splitAt(involved[0],start);
      [,tail]=splitAt(involved.at(-1),end);
    }catch(error){hint(error.message);return false;}
    let at=involved[0].start,target=at;
    const rows=parts.map((part,i)=>{
      const lastPart=i===parts.length-1;
      let runs=[...(i===0?head:[]),...(part?[['text',escapeText(part),part]]:[]),...(lastPart?tail:[])];
      if(!runs.some(run=>run[1]))runs=[['token','\\mbox{}','']];
      const size=runs.reduce((n,run)=>n+run[1].length,0);
      const block={kind:involved[0].kind,start:at,end:at+size,runs};
      if(lastPart)target=block.end-tail.reduce((n,run)=>n+run[1].length,0);
      at=block.end+2;
      return block;
    });
    const text=rows.map(block=>block.runs.map(run=>run[1]).join('')).join('\n\n');
    const oldStart=involved[0].start,oldEnd=involved.at(-1).end,shift=text.length-(oldEnd-oldStart);
    const nextNodes=Array.from(pane.children).filter(node=>Number(node.dataset.block)>last);
    for(const block of layout.slice(last+1)){block.start+=shift;block.end+=shift;}
    for(const node of nextNodes)node.dataset.block=Number(node.dataset.block)+rows.length-involved.length;
    const replaced=Array.from(pane.children).slice(first,last+1);
    firstRow.before(...rows.map((block,i)=>draw(block,first+i)));
    replaced.forEach(node=>node.remove());
    layout.splice(first,involved.length,...rows);
    updateSource(text,oldStart,oldEnd);
    focusRange(target,target,false);
    return true;
  }
  function balancedBrace(text, open){
    let depth=0;
    for(let i=open;i<text.length;i++){
      if(text[i]==='\\'){i++;continue;}
      if(text[i]==='{')depth++;
      else if(text[i]==='}'&&--depth===0)return i+1;
    }
    return text.length;
  }
  function openMath(raw,start,end){
    document.dispatchEvent(new CustomEvent('manuscript-math',{detail:{raw,start,end}}));
  }
  function writeCaption(raw, text) {
    const body = text.includes('\\') ? text : escapeText(text);
    const found = raw.match(/\\caption(?:\[[^\]]*\])?\s*\{/);
    if (found) {
      const open = found.index + found[0].length - 1, close = balancedBrace(raw, open);
      if (close < 0) return raw;
      return text ? raw.slice(0, open + 1) + body + raw.slice(close - 1) : raw.slice(0, found.index) + raw.slice(close);
    }
    if (!text) return raw;
    const env = raw.match(/\\begin\{(?:figure|table)\*?\}(?:\[[^\]]*\])?/);
    if (!env) return raw;
    return raw.slice(0, env.index + env[0].length) + '\n\\caption{' + body + '}' + raw.slice(env.index + env[0].length);
  }
  function commitObject(block, next) {
    const raw = block.sourceText || '';
    if (next === raw) return;
    let start = block.start, end = block.end;
    if (editor.value.slice(start, end) !== raw) {
      const at = editor.value.indexOf(raw);
      if (at < 0 || editor.value.indexOf(raw, at + raw.length) >= 0) return;
      start = at;
      end = at + raw.length;
    }
    editMarkup({ source: editor.value }, { start, end, text: next });
  }
  function alignButtons(block, label, key) {
    const raw = block.sourceText || '';
    const group = document.createElement('span'); group.className = 'align-group';
    const name = document.createElement('span'); name.textContent = label; group.append(name);
    const current = key === 'align' ? tex.tableAlign(raw) : tex.captionAlign(raw);
    for (const [value, text] of [['left', 'Links'], ['center', 'Mitte'], ['right', 'Rechts']]) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = text;
      button.setAttribute('aria-pressed', current === value ? 'true' : 'false');
      button.onclick = () => commitObject(block, key === 'align' ? tex.setTableAlign(raw, value) : tex.setCaptionAlign(raw, value));
      group.append(button);
    }
    return group;
  }
  function floatSelect(block) {
    const raw = block.sourceText || '';
    const place = document.createElement('select'); place.setAttribute('aria-label', 'Gleitumgebung');
    const current = tex.floatSpec(raw);
    const options = [['!htbp', 'hier, oben, unten oder Seite'], ['htbp', 'oben, unten oder Seite'], ['h', 'hier'], ['t', 'oben'], ['b', 'unten'], ['p', 'eigene Seite']];
    if (current && !options.some(([value]) => value === current)) options.unshift([current, current]);
    for (const [value, label] of options) place.add(new Option(label, value));
    place.value = current || '!htbp';
    place.onchange = () => commitObject(block, tex.setFloat(raw, place.value));
    return place;
  }
  function captionPlaceSelect(block) {
    const raw = block.sourceText || '';
    const place = document.createElement('select'); place.setAttribute('aria-label', 'Beschriftung oben oder unten');
    place.add(new Option('Beschriftung oben', 'top'));
    place.add(new Option('Beschriftung unten', 'bottom'));
    place.value = tex.captionPlace(raw);
    place.onchange = () => commitObject(block, tex.setCaptionPlace(raw, place.value));
    return place;
  }
  function cleanCaptionDisplay(rawCaption) {
    return tex.texToPlain(String(rawCaption || ''))
      .replace(/\\label\{[^{}]*\}/g, '')
      .replace(/\\(?:textbf|textit|emph|underline|textrm|textsf|texttt|textsc|mathrm|text|ensuremath)\{([^{}]*)\}/g, '$1')
      .replace(/\\,/g, '\u2009')
      .replace(/\\([;:])/g, '\u2005')
      .replace(/\\!/g, '')
      .replace(/\\([%&_#$~{}])/g, '$1')
      .replace(/~/g, '\u00a0')
      .replace(/---/g, '—')
      .replace(/--/g, '–')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function mountCaption(item, block) {
    const kind = block.objectType;
    if (kind !== 'figure' && kind !== 'table') return;
    const raw = block.sourceText || '';
    let node = item.querySelector(kind === 'table' ? 'caption' : 'figcaption');
    const serverRenderedCaption = node && node.dataset.empty !== '1' ? (node.textContent || '').trim() : '';
    if (!node) node = document.createElement(kind === 'table' ? 'caption' : 'figcaption');
    const stored = tex.captionBody(raw);
    const displayCaption = serverRenderedCaption || cleanCaptionDisplay(stored);
    const prefix = document.createElement('span');
    prefix.className = 'cap-prefix'; prefix.contentEditable = 'false';
    prefix.textContent = (kind === 'table' ? 'Table ' : 'Figure ') + (block.objectNumber ? block.objectNumber + ': ' : '');
    const field = document.createElement('span');
    field.className = 'cap-text';
    field.contentEditable = canEdit ? 'true' : 'false';
    field.spellcheck = true; field.setAttribute('role', 'textbox');
    field.setAttribute('aria-label', kind === 'table' ? 'Table caption' : 'Figure caption');
    if (displayCaption) field.textContent = displayCaption;
    else { field.dataset.empty = '1'; field.setAttribute('data-placeholder', 'Beschriftung hier eintippen'); }
    field.addEventListener('pointerdown', event => event.stopPropagation());
    field.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key === 'Enter') { event.preventDefault(); field.blur(); }
      else if (event.key === 'Escape') { event.preventDefault(); field.textContent = displayCaption; field.blur(); }
    });
    field.addEventListener('focusout', () => {
      if (!field.isConnected) return;
      const text = field.textContent.replace(/[\u00a0\u2009\u2005]/g, ' ').replace(/\s+/g, ' ').trim();
      const previous = displayCaption.replace(/[\u00a0\u2009\u2005]/g, ' ').replace(/\s+/g, ' ').trim();
      if (text === previous) return;
      commitObject(block, writeCaption(raw, text));
    });
    node.hidden = false; node.classList.toggle('cap-bottom', tex.captionPlace(raw) === 'bottom');
    node.replaceChildren(prefix, field);
    if (kind === 'table') {
      const table = item.querySelector('table');
      if (!table) return;
      if (tex.captionPlace(raw) === 'bottom') table.append(node); else table.prepend(node);
    } else {
      const frame = item.querySelector('.figure-frame');
      const figure = item.querySelector('figure');
      if (tex.captionPlace(raw) === 'top' && frame) frame.before(node);
      else if (tex.captionPlace(raw) === 'top' && figure) figure.prepend(node);
      else if (figure) figure.append(node);
      else item.append(node);
    }
  }
  function equationTools(block){
    const tools=document.createElement('div');tools.className='object-tools';
    const edit=document.createElement('button');edit.type='button';edit.textContent='Formel bearbeiten';
    edit.onclick=()=>openMath(block.sourceText,block.start,block.end);
    const place=document.createElement('select');place.setAttribute('aria-label','Formelposition');
    for(const [value,label] of [['left','Links'],['center','Mitte'],['right','Rechts']])place.add(new Option(label,value));
    const info=tex.equationInfo(block.sourceText||'');
    place.value=info?.align||'center';
    place.hidden=!info;
    place.onchange=()=>{
      // Only the surrounding environment changes; the formula itself stays as typed.
      const next=tex.setEquationAlign(block.sourceText||'',place.value);
      if(next!==block.sourceText)editMarkup({source:rendered},{start:block.start,end:block.end,text:next});
    };
    const remove=document.createElement('button');remove.type='button';remove.className='word-edit-object';remove.textContent='Entfernen';
    remove.onclick=()=>editMarkup({source:rendered},{start:block.start,end:block.end,text:''});
    tools.append(edit,place,remove);return tools;
  }
  // Table editor. It works on the LaTeX of the table and changes only what the
  // user touches: a cell, a row, a column, a line or the alignment. Citations,
  // formulas, column widths and booktabs rules in all other places stay as typed.
  function openTableEditor(block){
    let raw=block.sourceText||'';
    const dialog=document.createElement('dialog');dialog.className='table-studio';
    const title=document.createElement('h2');title.textContent='Tabelle bearbeiten';
    const status=document.createElement('p');status.setAttribute('role','status');status.className='studio-status';
    const close=document.createElement('button');close.type='button';close.textContent='Abbrechen';close.className='quiet';
    close.onclick=()=>dialog.close();
    dialog.addEventListener('close',()=>dialog.remove());
    if(!tex.parseTable(raw)){
      const note=document.createElement('p');
      note.textContent='Diese Tabelle hat einen besonderen Aufbau (zum Beispiel eine Tabelle in der Tabelle). Damit nichts verloren geht, lässt sie sich nur in der LaTeX-Ansicht ändern.';
      const jump=document.createElement('button');jump.type='button';jump.textContent='In der LaTeX-Ansicht zeigen';
      jump.onclick=()=>{dialog.close();toSource(block);};
      const actions=document.createElement('div');actions.className='actions';actions.append(jump,close);
      dialog.append(title,note,actions);document.body.append(dialog);dialog.showModal();return;
    }
    const grid=document.createElement('table');grid.className='studio-grid';
    const scroll=document.createElement('div');scroll.className='studio-scroll';scroll.append(grid);
    let active={row:0,col:0},inputs=[];
    const captionAt=()=>{
      const match=raw.match(/\\caption(?:\[[^\]]*\])?\s*\{/);
      if(!match)return null;
      const open=match.index+match[0].length-1,end=balancedBrace(raw,open);
      return {start:open+1,end:end-1};
    };
    const caption=document.createElement('input');caption.setAttribute('aria-label','Beschriftung');caption.placeholder='Beschriftung der Tabelle';
    let captionShown='';
    const loadCaption=()=>{
      const at=captionAt(),text=at?raw.slice(at.start,at.end):'';
      const plain=tex.cellPlain(text);
      captionShown=plain??text.replace(/\s+/g,' ').trim();
      caption.value=captionShown;caption.classList.toggle('latex-cell',plain===null&&Boolean(text));
    };
    function commit(){
      // Take over what was typed: only cells whose text differs from what was shown.
      const changes=[];
      inputs.forEach((line,row)=>line.forEach((input,col)=>{
        if(input.value===input.dataset.shown)return;
        changes.push({row,col,text:input.dataset.simple==='1'?tex.escapeCell(input.value):input.value});
      }));
      if(changes.length)raw=tex.setCells(raw,changes);
      if(caption.value!==captionShown){
        const at=captionAt(),text=caption.classList.contains('latex-cell')?caption.value:tex.escapeCell(caption.value);
        if(at)raw=raw.slice(0,at.start)+text+raw.slice(at.end);
        else if(caption.value.trim()){
          const env=raw.match(/\\begin\{table\*?\}(?:\[[^\]]*\])?[ \t]*\n?/);
          if(env)raw=raw.slice(0,env.index+env[0].length)+'\\caption{'+text+'}\n'+raw.slice(env.index+env[0].length);
        }
      }
    }
    function paint(){
      const model=tex.parseTable(raw),look=tex.tablePaint(raw),cells=tex.tableCells(model);
      grid.replaceChildren();inputs=[];
      cells.forEach((line,row)=>{
        const tr=grid.insertRow();inputs.push([]);
        for(let col=0;col<model.columns;col++){
          const td=tr.insertCell(),cell=line[col];
          let edges='';
          if(look.rules[row])edges+='t';if(look.rules[row+1])edges+='b';
          if(look.bars[col])edges+='l';if(look.bars[col+1])edges+='r';
          td.dataset.b=edges;
          if(!cell){td.className='studio-void';continue;}
          const input=document.createElement('input');
          input.value=cell.simple?cell.plain:cell.raw;
          input.dataset.shown=input.value;input.dataset.simple=cell.simple?'1':'0';
          if(!cell.simple){input.className='latex-cell';input.title='Diese Zelle enthält LaTeX, etwa ein Zitat oder eine Formel. Sie bleibt genau so, wie sie hier steht.';}
          input.onfocus=()=>{active={row,col};grid.querySelectorAll('.studio-active').forEach(node=>node.classList.remove('studio-active'));td.classList.add('studio-active');};
          td.append(input);inputs[row][col]=input;
        }
      });
      active.row=Math.min(active.row,model.rows.length-1);active.col=Math.min(active.col,model.columns-1);
      inputs[active.row]?.[active.col]?.closest('td')?.classList.add('studio-active');
      weight.value=look.weight;weight.disabled=look.booktabs;
      weight.title=look.booktabs?'Diese Tabelle nutzt booktabs-Linien. Deren Stärke legt die Vorlage fest.':'Linienstärke';
      for(const [group,value] of [[tableAlign,look.align],[capAlign,look.cap]]){
        group.querySelectorAll('button').forEach(node=>node.setAttribute('aria-pressed',String(node.dataset.value===value)));
      }
      loadCaption();
    }
    function run(action){
      commit();
      const next=action(tex.tablePaint(raw));
      if(next==null){status.textContent='Das geht bei dieser Tabelle nur in der LaTeX-Ansicht, weil sie verbundene Zellen oder besondere Spalten hat.';return;}
      status.textContent='';raw=next;paint();
      inputs[active.row]?.[active.col]?.focus();
    }
    const bar=(label,entries)=>{
      const group=document.createElement('div');group.className='studio-bar';
      const name=document.createElement('span');name.className='studio-label';name.textContent=label;group.append(name);
      for(const [text,action,hintText] of entries){
        const button=document.createElement('button');button.type='button';button.textContent=text;if(hintText)button.title=hintText;
        button.onclick=()=>run(action);group.append(button);
      }
      return group;
    };
    const rowsBar=bar('Zeilen',[
      ['Darüber einfügen',()=>tex.insertRow(raw,active.row,false)],
      ['Darunter einfügen',()=>{const next=tex.insertRow(raw,active.row,true);active.row++;return next;}],
      ['Zeile löschen',()=>tex.deleteRow(raw,active.row)]]);
    const colsBar=bar('Spalten',[
      ['Links einfügen',()=>tex.insertColumn(raw,active.col,false)],
      ['Rechts einfügen',()=>{const next=tex.insertColumn(raw,active.col,true);if(next!=null)active.col++;return next;}],
      ['Spalte löschen',()=>tex.deleteColumn(raw,active.col)]]);
    const linesBar=bar('Linien',[
      ['Über der Zeile',look=>tex.setRule(raw,active.row-1,!look.rules[active.row]),'Linie über der gewählten Zeile ein oder aus'],
      ['Unter der Zeile',look=>tex.setRule(raw,active.row,!look.rules[active.row+1]),'Linie unter der gewählten Zeile ein oder aus'],
      ['Links der Spalte',look=>tex.setBar(raw,active.col,!look.bars[active.col])],
      ['Rechts der Spalte',look=>tex.setBar(raw,active.col+1,!look.bars[active.col+1])],
      ['Alle',()=>tex.setAllLines(raw,'all')],['Nur außen',()=>tex.setAllLines(raw,'outer')],['Keine',()=>tex.setAllLines(raw,'none')]]);
    const weight=document.createElement('select');weight.setAttribute('aria-label','Linienstärke');
    weight.add(new Option('Dünne Linien','thin'));weight.add(new Option('Doppelte Linien','thick'));
    weight.onchange=()=>run(()=>tex.setWeight(raw,weight.value));
    linesBar.append(weight);
    const alignGroup=(label,apply)=>{
      const group=document.createElement('div');group.className='studio-bar';
      const name=document.createElement('span');name.className='studio-label';name.textContent=label;group.append(name);
      for(const [value,text] of [['left','Links'],['center','Mitte'],['right','Rechts']]){
        const button=document.createElement('button');button.type='button';button.textContent=text;button.dataset.value=value;
        button.onclick=()=>run(()=>apply(raw,value));group.append(button);
      }
      return group;
    };
    const tableAlign=alignGroup('Tabelle',tex.setTableAlign),capAlign=alignGroup('Beschriftung',tex.setCaptionAlign);
    const capLabel=document.createElement('label');capLabel.className='studio-caption';capLabel.append('Beschriftung ',caption);
    const wish=document.createElement('textarea');wish.rows=2;wish.placeholder='Wunsch an die KI, zum Beispiel: letzte Zeile als Summe hervorheben.';
    const ask=document.createElement('button');ask.type='button';ask.textContent='Mit der KI gestalten';ask.className='quiet';
    ask.onclick=async()=>{
      const note=wish.value.trim();
      if(!note){status.textContent='Schreib kurz, wie die Tabelle aussehen soll.';return;}
      commit();status.textContent='Die KI schaut sich die Tabelle an …';
      try{
        const response=await fetch('/authoring/generate',{method:'POST',headers:{'Content-Type':'application/json','X-Editor-Action':'generate-selection'},body:JSON.stringify({feature:'chat',model:document.querySelector('#ai-model')?.value||'codex',text:'Forme nur diese LaTeX-Tabelle um. Antworte ausschließlich mit einer table-Umgebung. Behalte Zahlen, Zitate, Formeln und Aussagen bei.\n\nWunsch: '+note+'\n\n'+raw})});
        const data=await response.json();
        if(!response.ok)throw Error(data.message||'Die KI ist nicht verbunden.');
        const next=(data.answer||'').match(/\\begin\{table\*?\}[\s\S]*\\end\{table\*?\}/);
        if(!next)throw Error('Die Antwort enthält keine Tabelle.');
        raw=next[0];paint();status.textContent='Vorschlag der KI steht in der Vorschau. Mit „Übernehmen“ kommt er ins Manuskript.';
      }catch(error){status.textContent=error.message;}
    };
    const ai=document.createElement('details');ai.className='studio-ai';
    const aiTitle=document.createElement('summary');aiTitle.textContent='Mit der KI gestalten';ai.append(aiTitle,wish,ask);
    const save=document.createElement('button');save.type='button';save.textContent='Übernehmen';
    save.onclick=async()=>{
      commit();
      if(raw!==block.sourceText)await editMarkup({source:rendered},{start:block.start,end:block.end,text:raw});
      dialog.close();
    };
    const hintLine=document.createElement('p');hintLine.className='studio-hint';
    hintLine.textContent='Zelle anklicken, dann Zeilen, Spalten oder Linien ändern. Grau hinterlegte Zellen enthalten LaTeX (Zitat oder Formel) und bleiben unverändert, solange du sie nicht bearbeitest.';
    const actions=document.createElement('div');actions.className='actions';actions.append(save,close);
    dialog.append(title,hintLine,capLabel,scroll,rowsBar,colsBar,linesBar,tableAlign,capAlign,ai,status,actions);
    paint();
    document.body.append(dialog);dialog.showModal();
    inputs[0]?.[0]?.focus();
  }
  // Earlier editor, kept only until the new one has proven itself. Not called.
  function legacyTableEditor(block, item){
    const table=item.querySelector('table');if(!table)return;
    const dialog=document.createElement('dialog');dialog.className='table-studio';
    const title=document.createElement('h2');title.textContent='Tabelle';
    const fields=[...table.rows].map(row=>[...row.cells].map(cell=>({text:cell.innerText.trim(),edges:cell.dataset.b||''})));
    if(!fields.length)fields.push([{text:'',edges:''},{text:'',edges:''}]);
    const preview=document.createElement('table');
    const drawLines=document.createElement('input');drawLines.type='checkbox';drawLines.id='table-draw-lines';
    const drawLabel=document.createElement('label');drawLabel.append(drawLines,' Linien zeichnen: auf den Rand einer Zelle klicken');
    const status=document.createElement('p');status.role='status';
    function paint(){
      preview.replaceChildren();
      fields.forEach((row,rowIndex)=>{
        const line=preview.insertRow();
        row.forEach((cell,column)=>{
          const td=line.insertCell();td.dataset.b=cell.edges||'';
          const input=document.createElement('input');input.value=cell.text;
          input.oninput=()=>{cell.text=input.value;};
          td.append(input);
          td.onpointerdown=event=>{
            if(!drawLines.checked)return;
            const rect=td.getBoundingClientRect();
            const edge=event.clientX>rect.right-14?'r':event.clientY>rect.bottom-14?'b':event.clientY<rect.top+14?'t':event.clientX<rect.left+14?'l':'';
            if(!edge)return;
            event.preventDefault();
            const set=new Set((cell.edges||'').split(''));
            if(set.has(edge))set.delete(edge);else set.add(edge);
            cell.edges=[...set].filter(mark=>'trbl'.includes(mark)).join(' ');
            td.dataset.b=cell.edges;
          };
        });
      });
    }
    function blank(){return {text:'',edges:''};}
    const bar=document.createElement('div');bar.className='studio-bar';
    for(const [label,action] of [['Zeile darunter',()=>fields.push(fields[0].map(blank))],['Zeile darüber',()=>fields.unshift(fields[0].map(blank))],['Spalte rechts',()=>fields.forEach(row=>row.push(blank()))],['Spalte links',()=>fields.forEach(row=>row.unshift(blank()))],['Zeile löschen',()=>{if(fields.length>1)fields.pop();}],['Spalte löschen',()=>{if(fields[0].length>1)fields.forEach(row=>row.pop());}]]){
      const button=document.createElement('button');button.type='button';button.textContent=label;
      button.onclick=()=>{action();paint();};
      bar.append(button);
    }
    const align={table:table.dataset.align||'center',caption:table.dataset.cap||'center'};
    function choice(label,key){
      const group=document.createElement('span');group.className='align-group';
      const name=document.createElement('span');name.textContent=label;group.append(name);
      for(const [value,text] of [['left','Links'],['center','Mitte'],['right','Rechts']]){
        const button=document.createElement('button');button.type='button';button.textContent=text;
        button.setAttribute('aria-pressed',align[key]===value?'true':'false');
        button.onclick=()=>{align[key]=value;group.querySelectorAll('button').forEach(item=>item.setAttribute('aria-pressed','false'));button.setAttribute('aria-pressed','true');};
        group.append(button);
      }
      return group;
    }
    const places=document.createElement('div');places.className='studio-bar';
    places.append(choice('Tabelle', 'table'),choice('Beschriftung','caption'));
    const wish=document.createElement('textarea');wish.placeholder='Zum Beispiel: Linien nur oben und unten, letzte Zeile als Summe, Beschriftung links.';
    const ask=document.createElement('button');ask.type='button';ask.textContent='Mit der KI gestalten';
    ask.onclick=async()=>{
      const note=wish.value.trim();
      if(!note){status.textContent='Schreib kurz, wie die Tabelle aussehen soll.';return;}
      status.textContent='Die KI schaut sich die Tabelle an …';
      try{
        const response=await fetch('/authoring/generate',{method:'POST',headers:{'Content-Type':'application/json','X-Editor-Action':'generate-selection'},body:JSON.stringify({feature:'chat',model:document.querySelector('#ai-model')?.value||'codex',text:'Forme nur diese LaTeX-Tabelle um. Antworte ausschließlich mit einer table-Umgebung. Behalte Zahlen und Aussagen bei.\n\nWunsch: '+note+'\n\n'+tableToLatex(table,block.sourceText||'')})});
        const data=await response.json();
        if(!response.ok)throw Error(data.message||'Die KI ist nicht verbunden.');
        const next=(data.answer||'').match(/\\begin\{table\}[\s\S]*\\end\{table\}/);
        if(!next)throw Error('Die Antwort enthält keine Tabelle.');
        await editMarkup({source:rendered},{start:block.start,end:block.end,text:next[0]+'\n'});
        dialog.close();
      }catch(error){status.textContent=error.message;}
    };
    const save=document.createElement('button');save.type='button';save.textContent='Übernehmen';
    const close=document.createElement('button');close.type='button';close.textContent='Schließen';
    save.onclick=()=>{
      const captionText=(table.querySelector('caption')?.innerText||table.dataset.caption||'').replace(/^Table\s+\d+:\s*/,'').trim();
      const columns=fields[0].length;
      table.replaceChildren();
      for(const row of fields){
        const line=table.insertRow();
        for(let column=0;column<columns;column++){
          const cell=line.insertCell();
          cell.textContent=row[column]?.text||'';
          cell.dataset.b=row[column]?.edges||'';
        }
      }
      if(captionText && captionText!=='Beschriftung anklicken'){
        const caption=document.createElement('caption');caption.textContent=captionText;table.prepend(caption);
      }
      table.dataset.align=align.table;table.dataset.cap=align.caption;
      table.dataset.caption=captionText==='Beschriftung anklicken'?'':captionText;
      editMarkup({source:rendered},{start:block.start,end:block.end,text:tableToLatex(table,block.sourceText||'')});
      dialog.close();
    };
    close.onclick=()=>dialog.close();
    dialog.addEventListener('close',()=>dialog.remove());
    dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
    paint();
    dialog.append(title,drawLabel,preview,bar,places,wish,ask,status,save,close);
    document.body.append(dialog);dialog.showModal();
  }
  function startTableDrag(event, block, item){
    event.preventDefault();event.stopPropagation();
    item.classList.add('is-dragging');
    item.style.pointerEvents='none';
    const move=ev=>{
      const row=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('#word-prose [data-block]');
      document.querySelectorAll('#word-prose .drop-target').forEach(node=>node.classList.remove('drop-target'));
      if(row&&row!==item)row.classList.add('drop-target');
    };
    const up=ev=>{
      document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);
      item.classList.remove('is-dragging');
      item.style.pointerEvents='';
      const row=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('#word-prose [data-block]');
      document.querySelectorAll('#word-prose .drop-target').forEach(node=>node.classList.remove('drop-target'));
      const target=row&&layout[Number(row.dataset.block)];
      if(!target||target===block)return;
      const src=rendered,chunk=src.slice(block.start,block.end);
      const insertAt=target.start<block.start?target.start:target.end;
      if(insertAt>=block.start&&insertAt<=block.end)return;
      const text=insertAt>block.end
        ?src.slice(0,block.start)+src.slice(block.end,insertAt)+'\n\n'+chunk+src.slice(insertAt)
        :src.slice(0,insertAt)+chunk+'\n\n'+src.slice(insertAt,block.start)+src.slice(block.end);
      editMarkup({source:src},{start:0,end:src.length,text});
    };
    document.addEventListener('pointermove',move);document.addEventListener('pointerup',up);
  }
  function draw(block,index){
    const headings={title:'h1',section:'h2',subsection:'h3',subsubsection:'h4',paragraph:'h4',label:'h3'};
    const p=document.createElement(headings[block.kind]||'p');p.dataset.block=index;
    if(block.kind==='label'){p.contentEditable='false';p.textContent=block.label;return p;}
    if(block.kind==='keyword'){
      p.className='word-keywords';p.contentEditable=canEdit?'true':'false';
      const words=block.runs.map(run=>run[2]).join(' ').replace(/\s*·\s*/g,', ').replace(/\s+/g,' ').trim();
      p.textContent=words||'keyword';
      p.addEventListener('focusout',()=>{
        const now=p.innerText.replace(/\s+/g,' ').trim();
        if(!now||now===words)return;
        const next=now.split(',').map(part=>part.trim()).filter(Boolean).join(' \\sep\n');
        editMarkup({source:rendered},{start:block.start,end:block.end,text:next});
      });
      return p;
    }
    if(block.kind==='object'){
      p.contentEditable='false';
      if(block.objectType==='lof'||block.objectType==='lot'){
        const isFig=block.objectType==='lof';
        const contents=document.createElement('nav');
        contents.className='word-contents';contents.contentEditable='false';contents.dataset.block=index;
        const header=document.createElement('div');header.className='toc-header';
        const headingTitle=document.createElement('strong');
        headingTitle.textContent=isFig?'Abbildungsverzeichnis':'Tabellenverzeichnis';
        const controls=document.createElement('div');controls.className='toc-controls';
        const refreshBtn=document.createElement('button');refreshBtn.type='button';refreshBtn.textContent='Aktualisieren';
        refreshBtn.onclick=()=>refresh();
        const manageBtn=document.createElement('button');manageBtn.type='button';manageBtn.textContent='Einrichten';
        manageBtn.onclick=()=>document.dispatchEvent(new CustomEvent(isFig?'manuscript-lof':'manuscript-lot'));
        const removeBtn=document.createElement('button');removeBtn.type='button';removeBtn.textContent='Entfernen';
        removeBtn.onclick=()=>document.dispatchEvent(new CustomEvent(isFig?'manuscript-lof-remove':'manuscript-lot-remove'));
        controls.append(refreshBtn,manageBtn,removeBtn);
        header.append(headingTitle,controls);
        contents.append(header);
        const list=document.createElement('ol');
        const items=Array.isArray(block.listItems)?block.listItems:[];
        for(const item of items){
          const entry=document.createElement('li');entry.dataset.level='section';
          const num=document.createElement('span');num.className='toc-num';
          num.textContent=(isFig?'Abb. ':'Tab. ')+item.number;
          const link=document.createElement('button');link.type='button';link.className='toc-link';
          link.textContent=item.title;
          link.title=isFig?'Zu dieser Abbildung springen':'Zu dieser Tabelle springen';
          link.onclick=()=>revealOffset(item.start);
          const dots=document.createElement('span');dots.className='toc-dots';dots.setAttribute('aria-hidden','true');
          entry.append(num,link,dots);
          list.append(entry);
        }
        if(!list.children.length){
          const empty=document.createElement('li');empty.className='toc-empty';
          empty.textContent=isFig?'Noch keine Abbildungen im Dokument vorhanden.':'Noch keine Tabellen im Dokument vorhanden.';
          list.append(empty);
        }
        contents.append(list);
        return contents;
      }
      if(block.contents){
        const contents=document.createElement('nav');
        contents.className='word-contents';contents.contentEditable='false';contents.dataset.block=index;
        const depthMatch=/\\setcounter\{tocdepth\}\{(\d+)\}/.exec(editor.value);
        const tocDepth=Math.min(3,Math.max(1,depthMatch?Number(depthMatch[1]):3));
        const depthRank={section:1,subsection:2,subsubsection:3,paragraph:4};
        const headings=tex.headingRows(editor.value);

        const header=document.createElement('div');header.className='toc-header';
        const headingTitle=document.createElement('strong');headingTitle.textContent='Inhaltsverzeichnis';
        const controls=document.createElement('div');controls.className='toc-controls';

        const depthSel=document.createElement('select');
        depthSel.className='toc-depth-select';depthSel.setAttribute('aria-label','Verzeichnistiefe');
        for(const [val,lbl] of [['1','Tiefe 1'],['2','Tiefe 2'],['3','Tiefe 3']])depthSel.add(new Option(lbl,val));
        depthSel.value=String(tocDepth);
        depthSel.onchange=()=>document.dispatchEvent(new CustomEvent('manuscript-toc-depth',{detail:{depth:Number(depthSel.value)}}));

        const refreshBtn=document.createElement('button');refreshBtn.type='button';refreshBtn.textContent='Aktualisieren';
        refreshBtn.title='Überschriften und Nummerierung neu einlesen';
        refreshBtn.onclick=()=>refresh();

        const setup=document.createElement('button');setup.type='button';setup.className='toc-setup';setup.textContent='Einrichten';
        setup.title='Tiefe, Einträge und Reihenfolge festlegen';
        setup.onclick=()=>document.dispatchEvent(new CustomEvent('manuscript-toc'));

        const removeBtn=document.createElement('button');removeBtn.type='button';removeBtn.className='toc-remove';removeBtn.textContent='Entfernen';
        removeBtn.title='Inhaltsverzeichnis aus dem Dokument entfernen';
        removeBtn.onclick=()=>document.dispatchEvent(new CustomEvent('manuscript-toc-remove'));

        controls.append(depthSel,refreshBtn);
        if(headings.length&&block.start>headings[0].cmd){
          const toFront=document.createElement('button');toFront.type='button';toFront.textContent='An den Anfang';
          toFront.title='Inhaltsverzeichnis an den Beginn des Manuskripts verschieben';
          toFront.onclick=()=>document.dispatchEvent(new CustomEvent('manuscript-toc-move-front'));
          controls.append(toFront);
        }
        controls.append(setup,removeBtn);
        header.append(headingTitle,controls);
        contents.append(header);

        const list=document.createElement('ol');
        for(const item of block.contents){
          if(item.starred||(depthRank[item.kind]||3)>tocDepth)continue;
          const row=headings.find(entry=>entry.level===item.kind&&entry.cmd<=item.start&&entry.titleEnd>=item.start)
            ||headings.find(entry=>entry.level===item.kind&&entry.titleStart>=item.start&&entry.titleStart<item.end);
          if(row?.starred)continue;
          const entry=document.createElement('li');entry.dataset.level=item.kind;
          const num=document.createElement('span');num.className='toc-num';
          num.textContent=row?.number?row.number:'';
          const link=document.createElement('button');link.type='button';link.className='toc-link';
          link.textContent=item.title;
          link.title='Zu diesem Abschnitt springen';
          link.onclick=()=>revealOffset(row?row.titleStart:item.start);
          const dots=document.createElement('span');dots.className='toc-dots';dots.setAttribute('aria-hidden','true');
          entry.append(num,link,dots);
          if(row&&canEdit){
            const move=(dir,label)=>{
              const button=document.createElement('button');button.type='button';button.className='toc-move';button.textContent=label;
              button.title=dir<0?'Abschnitt nach oben':'Abschnitt nach unten';
              button.onclick=()=>document.dispatchEvent(new CustomEvent('manuscript-toc-move',{detail:{cmd:row.cmd,dir}}));
              return button;
            };
            entry.append(move(-1,'↑'),move(1,'↓'));
          }
          list.append(entry);
        }
        if(!list.childElementCount){
          const emptyLi=document.createElement('li');emptyLi.className='toc-empty';
          emptyLi.textContent='Keine Überschriften für die gewählte Tiefe vorhanden.';
          list.append(emptyLi);
        }
        contents.append(list);return contents;
      }
      if(block.objectType==='frontmatter'){
        const item=document.createElement('div');
        item.className='word-native-object word-front-card';item.dataset.block=index;item.contentEditable='false';
        item.append(objectFragment(block.html||''));
        const edit=document.createElement('button');
        edit.type='button';edit.className='word-front-edit';edit.textContent='Titelblatt bearbeiten';
        edit.onclick=()=>document.getElementById('front-open')?.click();
        item.append(edit);
        return item;
      }
      if(block.objectType==='metadata'){
        const item=document.createElement('div');
        item.className='word-metadata';item.dataset.block=index;item.contentEditable='false';
        if(block.marker){
          const sup=document.createElement('sup');
          sup.textContent=block.marker;sup.contentEditable='false';item.append(sup,' ');
        }
        const plain=document.createElement('div');
        plain.append(objectFragment(block.html||''));
        item.append(document.createTextNode((plain.textContent||'').replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?(?:\{[^}]*\})?/g,'').replace(/[{}]/g,'').replace(/\s+/g,' ').trim()||''));
        return item;
      }
      // Flat lists arrive as one editable row per item (kind "item"). Nested or
      // unusual lists are shown as rendered and stay untouched. The two editors
      // below rewrote the whole list and are switched off.
      if(false&&(block.objectType==='itemize'||block.objectType==='enumerate')){
        const list=document.createElement(block.objectType==='enumerate'?'ol':'ul');
        list.className='word-list';list.dataset.block=index;
        const raw=block.sourceText||'';
        const kind=document.createElement('select');kind.setAttribute('aria-label','Listenzeichen');
        for(const [value,label] of [['bullet','Punkt'],['arrow','Pfeil'],['number','1. 2. 3.'],['letter','a. b. c.']])kind.add(new Option(label,value));
        kind.value=/\\begin\{enumerate\}/.test(raw)?(/\\item\[a/.test(raw)?'letter':'number'):(/rightarrow/.test(raw)?'arrow':'bullet');
        const items=[...raw.matchAll(/\\item(?:\[[^\]]*\])?\s*([^\n]*)/g)].map(match=>match[1].trim());
        const write=(rows,style)=>{
          const marks={bullet:'itemize',arrow:'itemize',number:'enumerate',letter:'enumerate'};
          const body=rows.map((text,i)=>{
            const tag=style==='arrow'?'\\item[$\\rightarrow$] ':style==='letter'?'\\item['+String.fromCharCode(97+i)+')] ': '\\item ';
            return tag+text;
          }).join('\n');
          const next='\\begin{'+marks[style]+'}\n'+body+'\n\\end{'+marks[style]+'}';
          editMarkup({source:rendered},{start:block.start,end:block.end,text:next});
        };
        items.forEach((text,index)=>{
          const line=document.createElement('li');line.contentEditable=canEdit?'true':'false';line.textContent=text;
          line.addEventListener('keydown',event=>{
            if(event.key!=='Enter')return;
            event.preventDefault();
            const current=[...list.querySelectorAll('li')].map(node=>node.innerText.replace(/\s+/g,' ').trim());
            if(!line.innerText.trim()){
              current.splice(index,1);
              const kept=current.filter(Boolean);
              const env=kind.value==='letter'||kind.value==='number'?'enumerate':'itemize';
              const body=kept.map((row,i)=>((kind.value==='arrow'?'\\item[$\\rightarrow$] ':kind.value==='letter'?'\\item['+String.fromCharCode(97+i)+')] ':'\\item ')+row)).join('\n');
              const next=(kept.length?'\\begin{'+env+'}\n'+body+'\n\\end{'+env+'}\n\n':'')+'\\mbox{}';
              editMarkup({source:rendered},{start:block.start,end:block.end,text:next});
              return;
            }
            current.splice(index+1,0,'');
            write(current,kind.value);
          });
          line.addEventListener('focusout',()=>{
            if(list.contains(document.activeElement))return;
            write([...list.querySelectorAll('li')].map(node=>node.innerText.replace(/\s+/g,' ').trim()).filter(Boolean),kind.value);
          });
          list.append(line);
        });
        kind.onchange=()=>write([...list.querySelectorAll('li')].map(node=>node.innerText.replace(/\s+/g,' ').trim()).filter(Boolean),kind.value);
        const box=document.createElement('div');box.className='word-native-object';box.dataset.block=index;box.contentEditable='false';
        box.append(kind,list);return box;
      }
      if(false&&block.objectType==='description'){
        const box=document.createElement('div');box.className='word-abbreviations';box.dataset.block=index;
        const list=document.createElement('dl');
        for(const entry of (block.sourceText||'').matchAll(/\\item\[([^\]]+)\][ \t]*([^\n]*)/g)){
          const meaning=entry[2].replace(/\\[a-zA-Z]+\{?|[{}]/g,'').trim();
          if(!meaning||meaning==='…')continue;
          const term=document.createElement('dt');term.textContent=entry[1];term.contentEditable=canEdit?'true':'false';
          const defined=document.createElement('dd');defined.textContent=meaning;defined.contentEditable=canEdit?'true':'false';
          list.append(term,defined);
        }
        list.addEventListener('focusout',()=>{
          if(list.contains(document.activeElement))return;
          const lines=[...list.querySelectorAll('dt')].map(term=>{
            const abbr=term.innerText.trim(),meaning=term.nextElementSibling?.innerText.replace(/\s+/g,' ').trim();
            return abbr&&meaning?'\\item['+escapeText(abbr)+'] '+escapeText(meaning):'';
          }).filter(Boolean);
          if(!lines.length)return;
          const next='\\begin{description}\n'+lines.join('\n')+'\n\\end{description}';
          if(next.trim()!==(block.sourceText||'').trim())editMarkup({source:rendered},{start:block.start,end:block.end,text:next});
        });
        const more=document.createElement('button');more.type='button';more.textContent='Danach weiter';
        more.onclick=()=>editMarkup({source:rendered},{start:block.end,end:block.end,text:'\n\n\\mbox{}'});
        box.append(list,more);return box;
      }
      if(block.html){
        const item=document.createElement('div');item.className='word-native-object';item.dataset.block=index;item.contentEditable='false';
        item.append(objectFragment(block.html));
        if(item.textContent.trim()||item.querySelector('img,math,table')){
          if(block.objectType==='table'){
            const table=item.querySelector('table');
            paintTableBorders(table,block.sourceText||'');
            const raw=block.sourceText||'';
            if(table){
              const look=tex.tablePaint(raw);
              table.dataset.align=look?.align||tex.tableAlign(raw);
              table.dataset.cap=look?.cap||tex.captionAlign(raw);
              table.dataset.weight=look?.weight||'thin';
              item.style.textAlign=table.dataset.align;
              const caption=table.querySelector('caption');
              if(caption)caption.style.textAlign=table.dataset.cap;
              if(!caption){
                const empty=document.createElement('caption');empty.dataset.empty='1';empty.textContent='Beschriftung anklicken';
                table.prepend(empty);
              }
            }
            const tools=document.createElement('div');tools.className='object-tools';
            const edit=document.createElement('button');edit.type='button';edit.textContent='Tabelle bearbeiten';
            edit.onclick=()=>openTableEditor(block,item);
            const weight=document.createElement('select');weight.setAttribute('aria-label','Linienstärke');
            weight.add(new Option('Dünne Linien','thin'));weight.add(new Option('Dicke Linien','thick'));
            weight.value=table?.dataset.weight||'thin';
            weight.onchange=()=>editMarkup({source:rendered},{start:block.start,end:block.end,text:tex.setWeight(raw,weight.value)});
            if(/\\(?:toprule|midrule|bottomrule)\b/.test(raw))weight.hidden=true;
            const rules=document.createElement('button');rules.type='button';rules.textContent='Linien zeichnen';
            rules.onclick=()=>{const on=item.classList.toggle('drawing-rules');rules.setAttribute('aria-pressed',String(on));};
            const remove=document.createElement('button');remove.type='button';remove.className='word-edit-object';remove.textContent='Entfernen';
            remove.onclick=()=>editMarkup({source:rendered},{start:block.start,end:block.end,text:''});
            const alignGroup=(label,key)=>{
              const group=document.createElement('span');group.className='align-group';
              const name=document.createElement('span');name.textContent=label;group.append(name);
              for(const [value,text] of [['left','Links'],['center','Mitte'],['right','Rechts']]){
                const button=document.createElement('button');button.type='button';button.textContent=text;
                button.setAttribute('aria-pressed',(table?.dataset[key]||'center')===value?'true':'false');
                button.onclick=()=>{
                  if(!table)return;
                  const next=key==='align'?tex.setTableAlign(raw,value):tex.setCaptionAlign(raw,value);
                  if(next!==raw)editMarkup({source:rendered},{start:block.start,end:block.end,text:next});
                };
                group.append(button);
              }
              return group;
            };
            tools.append(edit,rules,weight,alignGroup('Tabelle','align'),alignGroup('Beschriftung','cap'),floatSelect(block),captionPlaceSelect(block),remove);item.prepend(tools);
            item.classList.add('table-draggable');
            item.title='Tabelle ziehen und zwischen den Absätzen ablegen. Doppelklick öffnet die Bearbeitung.';
            item.addEventListener('dblclick',event=>{
              if(event.target.closest('button,select,caption,figcaption,input,label'))return;
              openTableEditor(block,item);
            });
            item.addEventListener('pointerdown',event=>{
              if(event.target.closest('button,input,select,a,caption,figcaption,label'))return;
              const cell=event.target.closest('td,th');
              const drawing=item.classList.contains('drawing-rules');
              if(cell){
                const rect=cell.getBoundingClientRect(),zone=drawing?18:10;
                const edge=event.clientX>rect.right-zone?'r':event.clientY>rect.bottom-zone?'b':event.clientY<rect.top+zone?'t':event.clientX<rect.left+zone?'l':'';
                if(edge&&drawing){
                  event.preventDefault();event.stopPropagation();
                  // A line belongs to a whole row or column, as in LaTeX. Only that rule changes.
                  const look=tex.tablePaint(raw);
                  if(!look||look.rows!==table.rows.length){hint('Linien dieser Tabelle bitte über „Tabelle bearbeiten“ ändern.');return;}
                  const row=cell.parentElement.rowIndex,column=Number(cell.dataset.col||cell.cellIndex),span=cell.colSpan||1;
                  const next=edge==='t'?tex.setRule(raw,row-1,!look.rules[row]):edge==='b'?tex.setRule(raw,row,!look.rules[row+1])
                    :edge==='l'?tex.setBar(raw,column,!look.bars[column]):tex.setBar(raw,column+span,!look.bars[column+span]);
                  if(next==null){hint('Senkrechte Linien dieser Tabelle bitte in der LaTeX-Ansicht ändern.');return;}
                  if(next!==raw)editMarkup({source:rendered},{start:block.start,end:block.end,text:next});
                  return;
                }
                if(drawing)return;
              }
              if(event.target.closest('caption,figcaption,.caption-edit'))return;
              startTableDrag(event,block,item);
            });
          }
          const formula=tex.equationInfo(block.sourceText||'');
          if(formula||/^(?:equation|align|gather|multline|flalign)\*?$/.test(block.objectType||'')){
            item.classList.add('word-equation');
            item.dataset.align=formula?.align||'center';
            if(block.equation){
              const number=document.createElement('span');number.className='eq-number';number.textContent='('+block.equation+')';
              item.append(number);
            }
            item.prepend(equationTools(block));
            item.tabIndex=0;
          }
          if(block.objectType==='figure'&&item.querySelector('img')){
            const image=item.querySelector('img'),frame=document.createElement('div');
            frame.className='figure-frame';image.replaceWith(frame);frame.append(image);
            const imgFileMatch=/\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/.exec(block.sourceText||'');
            const imgFileLabel=imgFileMatch?imgFileMatch[1].trim().split('/').pop():'Abbildung';
            image.addEventListener('error',()=>{
              if(frame.querySelector('.figure-missing'))return;
              image.hidden=true;
              const placeholder=document.createElement('div');
              placeholder.className='figure-missing';
              const title=document.createElement('strong');
              title.textContent='Abbildung '+(block.objectNumber||'')+': '+imgFileLabel;
              const hintEl=document.createElement('span');
              hintEl.textContent='Bilddatei liegt nicht im Projektordner – über „Einfügen → Bild hochladen“ hinzufügen.';
              placeholder.append(title,hintEl);
              frame.prepend(placeholder);
            },{once:true});
            const width=/\bwidth\s*=\s*([\d.]+)\\linewidth/.exec(block.sourceText||'');
            if(width)frame.style.width=(Number(width[1])*100)+'%';
            const corner=document.createElement('button');
            corner.type='button';corner.className='figure-resize';corner.title='Bildgröße ziehen';corner.textContent='↘';
            const field=document.createElement('input');
            field.type='number';field.min='15';field.max='100';field.step='1';field.className='figure-percent';
            field.value=String(Math.round(Number(width?.[1]||0.85)*100));field.setAttribute('aria-label','Bildbreite in Prozent');
            const applyWidth=percent=>{
              const fraction=Math.max(0.15,Math.min(1,percent/100));
              const raw=block.sourceText||'';
              const spec='width='+fraction.toFixed(2)+'\\linewidth';
              const next=/width\s*=\s*[\d.]+\\linewidth/.test(raw)?raw.replace(/width\s*=\s*[\d.]+\\linewidth/,spec)
                :raw.replace(/\\includegraphics\s*(\[[^\]]*\])?/,(all,opt)=>opt?'\\includegraphics['+spec+','+opt.slice(1):'\\includegraphics['+spec+']');
              if(next!==raw)editMarkup({source:rendered},{start:block.start,end:block.end,text:next});
            };
            corner.addEventListener('pointerdown',event=>{
              event.preventDefault();event.stopPropagation();
              const origin=event.clientX,startWidth=frame.getBoundingClientRect().width,limit=item.clientWidth||startWidth;
              const move=ev=>{const next=Math.round(Math.max(15,Math.min(100,(startWidth+(ev.clientX-origin))/limit*100)));field.value=String(next);frame.style.width=next+'%';};
              const up=()=>{document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);applyWidth(Number(field.value));};
              document.addEventListener('pointermove',move);document.addEventListener('pointerup',up);
            });
            field.addEventListener('change',()=>applyWidth(Number(field.value)));
            if(!item.querySelector('figcaption')){
              const empty=document.createElement('figcaption');empty.dataset.empty='1';empty.textContent='Beschriftung anklicken';
              item.append(empty);
            }
            frame.append(corner);item.append(field);
            const tools=document.createElement('div');tools.className='object-tools';
            const taskBtn=document.createElement('button');
            taskBtn.type='button';taskBtn.className='word-task-object';taskBtn.textContent='Als Aufgabe';
            taskBtn.title='Aufgabe zu dieser Abbildung erstellen';
            taskBtn.onclick=()=>window.manuscriptWorkspace?.createTaskFromContext({kind:'figure',label:'Abbildung '+(block.objectNumber||'')+' prüfen',quote:(block.caption||imgFileLabel||'Abbildung'),start:block.start});
            tools.append(alignButtons(block,'Abbildung','align'),alignButtons(block,'Beschriftung','cap'),floatSelect(block),captionPlaceSelect(block),taskBtn);
            const remove=document.createElement('button');
            remove.type='button';remove.className='word-edit-object';remove.textContent='Bild entfernen';
            remove.onclick=()=>editMarkup({source:rendered},{start:block.start,end:block.end,text:''});
            item.prepend(tools,remove);
          }
          if((block.objectType==='figure'||block.objectType==='table')&&!item.querySelector('.object-tools')){
            const tools=document.createElement('div');tools.className='object-tools';
            const kindLabel=block.objectType==='table'?'Tabelle':'Abbildung';
            const taskBtn=document.createElement('button');
            taskBtn.type='button';taskBtn.className='word-task-object';taskBtn.textContent='Als Aufgabe';
            taskBtn.title='Aufgabe zu diesem Element erstellen';
            taskBtn.onclick=()=>window.manuscriptWorkspace?.createTaskFromContext({kind:block.objectType,label:kindLabel+' '+(block.objectNumber||'')+' prüfen',quote:(block.caption||kindLabel),start:block.start});
            tools.append(alignButtons(block,kindLabel,'align'),alignButtons(block,'Beschriftung','cap'),floatSelect(block),captionPlaceSelect(block),taskBtn);
            item.prepend(tools);
          }
          if(block.objectType==='figure'||block.objectType==='table')mountCaption(item,block);
          return item;
        }
      }
      if(/^(?:equation|align|flalign|gather|multline)\*?$/.test(block.objectType||'')&&block.sourceText){
        const item=document.createElement('div');
        item.className='word-native-object word-equation';item.dataset.block=index;item.contentEditable='false';item.tabIndex=0;
        const formula=tex.equationInfo(block.sourceText);
        const rawBody=(formula?formula.body:block.sourceText.replace(/\\begin\{[^}]+\}|\\end\{[^}]+\}/g,''))
          .replace(/\\label\{[^{}]*\}/g,'')
          .replace(/\\(?:nonumber|notag)\b/g,'')
          .trim();
        item.dataset.align=formula?.align||'center';
        const math=document.createElement('span');math.className='word-math';
        const lines=rawBody.split(/\\\\(?:\s*\[[^\]]*\])?/).map(line=>line.trim()).filter(Boolean);
        if(lines.length>1){
          lines.forEach(line=>{
            const row=document.createElement('span');row.className='eq-line';
            row.append(renderTex(line));
            math.append(row);
          });
        }else{
          math.append(renderTex(lines[0]||rawBody));
        }
        item.append(math);
        if(block.equation){const number=document.createElement('span');number.className='eq-number';number.textContent='('+block.equation+')';item.append(number);}
        item.prepend(equationTools(block));
        return item;
      }
      const b=document.createElement('button');
      b.type='button';b.className='word-object';b.textContent='Element';
      const remove=document.createElement('button');
      remove.type='button';remove.className='word-edit-object';remove.textContent='Entfernen';
      remove.onclick=()=>editMarkup({source:rendered},{start:block.start,end:block.end,text:''});
      p.append(b,remove);return p;
    }
    p.dataset.editableRow='';
    p.className='word-editable';
    p.spellcheck=true;p.lang='en-GB';
    if(block.kind==='item'){
      p.classList.add('word-item');p.dataset.list=block.list||'bullet';
      if(block.first)p.classList.add('item-first');
      if(block.last)p.classList.add('item-last');
      const mark=document.createElement('span');mark.className='item-mark';mark.contentEditable='false';
      const resolvedMark=(tex.listMarkText(block)||block.mark||'').trim();
      mark.textContent=resolvedMark||(block.list==='number'?'1.':block.list==='letter'?'a)':block.list==='arrow'?'→':'•');
      p.append(mark);
      if(!block.runs.some(run=>run[1])){
        // Empty items need a mapped text node so typing is written back into the \\item body.
        const span=document.createElement('span');span.className='empty-paragraph';
        const item=['text','',''];sourceRuns.set(span,item);block.runs=[item];
        span.append(document.createTextNode('\u200b'));p.append(span);return p;
      }
    }
    if(block.wordStyle)p.dataset.wordStyle=block.wordStyle;
    const style=paragraphStyles[block.kind];
    if(style?.family&&paragraphFamilies[style.family])p.style.fontFamily=paragraphFamilies[style.family];
      if(style?.size)p.style.fontSize=style.size+'pt';
      if(block.align){p.style.textAlign=block.align;p.dataset.align=block.align;}
      if(block.indent>0){p.style.paddingLeft=(Math.min(6,block.indent)*24)+'px';p.dataset.indent=String(block.indent);}
      if(block.shading){p.style.backgroundColor=block.shading;p.style.padding='4px 8px';p.style.borderRadius='3px';p.dataset.shading=block.shading;}
      if(block.border&&block.border!=='none'){
        p.dataset.border=block.border;
        if(block.border==='box'||block.border==='all'){p.style.border='1px solid #9aa4ad';p.style.padding='5px 8px';p.style.borderRadius='2px';}
        else if(block.border==='bottom'){p.style.borderBottom='1.5px solid #59656e';p.style.paddingBottom='4px';}
        else if(block.border==='top'){p.style.borderTop='1.5px solid #59656e';p.style.paddingTop='4px';}
        else if(block.border==='left'){p.style.borderLeft='3px solid #2e6b4e';p.style.paddingLeft='10px';}
      }
      if(block.lineSpacing){p.style.lineHeight=String(block.lineSpacing);p.dataset.lineSpacing=String(block.lineSpacing);}
      if(block.number&&block.kind!=='item'){
        const num=document.createElement('span');num.className='heading-number';num.contentEditable='false';
        num.textContent=block.number+' ';p.append(num);
      }
    if(block.kind==='prose'&&block.runs.length===1&&block.runs[0][1]==='\\mbox{}'){
      const span=document.createElement('span');span.className='empty-paragraph';
      span.append(document.createTextNode('\u200b'));p.append(span);return p;
    }
    let cursor=block.start;
    block.runs.forEach((run,runIdx)=>{
      const [kind,raw,display]=run;
      const tokenStart=cursor;cursor+=raw.length;
      if(!raw&&!display)return;
      const span=document.createElement('span');
      const citation=/^\\(?:[A-Za-z]*cite[A-Za-z]*)\*?(?:\s*\[[^\]]*\])*\s*\{([^{}]+)\}$/.exec(raw);
      const refMatch=/^\\(eq|auto|page|[cC])?ref\*?(?:\[[^\]]*\])?\{([^{}]+)\}$/.exec(raw);
      const reference=Boolean(refMatch);
      const fmt=simpleFormat(run);
      const isTextStyleToken=/^\{\\(?:fontsize|fontfamily|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge)\b/.test(raw)||/^\\(?:textbf|textit|emph|underline|uline|sout|hl|textsubscript|textsuperscript|textcolor|colorbox|textsf|texttt|textrm|textsc)\b/.test(raw);
      const math=!citation&&!reference&&!fmt&&!isTextStyleToken&&/^(?:\$|\\\(|\\\[|\\ensuremath\{)/.test(raw);
      if(math){
        span.append(renderTex(raw));
      }else if(refMatch){
        const refPrefix=refMatch[1]||'';
        const refKey=refMatch[2]||'';
        let label=String(display||refKey).replace(/^\[|\]$/g,'');
        const prevText=block.runs.slice(Math.max(0,runIdx-3),runIdx).map(r=>String(r?.[2]??r?.[1]??'')).join('');
        const hasPrecedingNoun=/(?:Fig\.?|Figures?|Abb\.?|Abbildungen?|Tab\.?|Tables?|Tabellen?|Sec\.?|Sections?|Abschn\.?|Abschnitten?|Eq\.?|Equations?|Gleichungen?|App\.?|Appendix|Anhang|Suppl\.?|S)\s*[~ ]?\s*$/i.test(prevText);
        const isGermanDoc=/\\usepackage(?:\[[^\]]*\b(?:ngerman|german)\b[^\]]*\])?\{babel\}|\\selectlanguage\{(?:ngerman|german)\}/i.test(String(editor?.value||''));
        if(refPrefix==='eq'){
          if(!label.startsWith('('))label=`(${label})`;
        }else if((refPrefix==='auto'||refPrefix==='c'||refPrefix==='C')&&!hasPrecedingNoun){
          if(/^fig:/i.test(refKey)&&!/^(?:Abb|Fig)/i.test(label))label=`${isGermanDoc?'Abb.':'Fig.'} ${label}`;
          else if(/^tab:/i.test(refKey)&&!/^Tab/i.test(label))label=`${isGermanDoc?'Tab.':'Table'} ${label}`;
          else if(/^sec:/i.test(refKey)&&!/^(?:Abschn|Sec)/i.test(label))label=`${isGermanDoc?'Abschn.':'Section'} ${label}`;
        }
        span.append(document.createTextNode(label));
        span.classList.add('word-ref-chip');
        span.title=`Querverweis: ${refKey}`;
      }else{
        // Guard against any accidental raw LaTeX macro leaking into Word-mode display text
        let cleanDisplay=String(display??'');
        if(isTextStyleToken&&/\\(?:textbf|textit|emph|underline|uline|sout|hl|textsubscript|textsuperscript|textcolor|colorbox)\b/.test(cleanDisplay)){
          cleanDisplay=cleanDisplay
            .replace(/\\(?:textcolor|colorbox)(?:\[[^\]]*\])?\{[^{}]*\}\{([^{}]*)\}/g,'$1')
            .replace(/\\(?:textbf|textit|emph|underline|uline|sout|hl|textsubscript|textsuperscript|textsf|texttt|textrm|textsc)\{([^{}]*)\}/g,'$1');
        }
        span.append(document.createTextNode(cleanDisplay));
      }
      sourceRuns.set(span,run);
      // Apply ALL nested inline formatting tokens present in raw (so e.g. \textbf{\textit{...}} shows bold+italic cleanly)
      const applyStyleToken=st=>{
        if(!st)return;
        if(st.startsWith('fontsize:'))span.style.fontSize=st.slice(9)+'pt';
        else if(st.startsWith('family:'))span.style.fontFamily=cssFamily[st.slice(7)]||'serif';
        else if(st.startsWith('color:'))span.style.color=st.slice(6);
        else if(st.startsWith('bg:')){span.style.backgroundColor=st.slice(3);span.style.padding='0 2px';span.style.borderRadius='2px';}
        else if(st.startsWith('href:')){span.style.color='#1b5e91';span.style.textDecoration='underline';span.title=st.slice(5);}
        else if(appearance[st])Object.assign(span.style,appearance[st]);
      };
      if(fmt?.[1]){
        applyStyleToken(fmt[1]);
      }else if(isTextStyleToken){
        for(const m of raw.matchAll(/\\(textbf|textit|emph|underline|uline|sout|hl|textsubscript|textsuperscript|textsf|texttt|textrm|textsc|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge)\b/g)){
          const cmd=m[1]==='uline'?'underline':m[1];
          applyStyleToken(cmd);
        }
        const tc=/\\textcolor(?:\[HTML\])?\{([#A-Za-z0-9]+)\}/.exec(raw);
        if(tc)applyStyleToken('color:'+(/^[0-9a-f]{6}$/i.test(tc[1])?'#'+tc[1]:tc[1]));
        const cb=/\\colorbox(?:\[HTML\])?\{([#A-Za-z0-9]+)\}/.exec(raw);
        if(cb)applyStyleToken('bg:'+(/^[0-9a-f]{6}$/i.test(cb[1])?'#'+cb[1]:cb[1]));
        const fs=/\\fontsize\{(\d+(?:\.\d+)?)(?:pt)?\}/.exec(raw);
        if(fs)applyStyleToken('fontsize:'+fs[1]);
        const ff=/\\fontfamily\{([a-z0-9]+)\}/.exec(raw);
        if(ff)applyStyleToken('family:'+ff[1]);
      }else{
        const fallbackStyle=/^(\{)?\\([A-Za-z]+)/.exec(raw)?.[2];
        if(fallbackStyle)applyStyleToken(fallbackStyle);
      }
      if(kind!=='text'&&!fmt&&!isTextStyleToken){
        span.contentEditable='false';
        span.classList.add('word-token');
        if(citation){
          span.dataset.keys=citation[1];
          span.classList.add('citation-link');
          span.tabIndex=0;span.setAttribute('role','button');span.title='Zitierte Quellen öffnen';
          const open=()=>onCitation(citation[1].split(',').map(key=>key.trim()));
          span.addEventListener('click',()=>{if(getSelection()?.isCollapsed)open();});
          span.addEventListener('keydown',event=>{
            if(event.key==='Enter'||event.key===' '){event.preventDefault();open();}
          });
        }else if(math){
          span.classList.add('word-math');
          span.title='Formel bearbeiten';
          span.addEventListener('dblclick',()=>openMath(raw,tokenStart,tokenStart+raw.length));
        }
      }
      p.append(span);
    });
    if(!p.hasChildNodes())p.append(document.createElement('br'));
    return p;
  }
  async function refresh() {
    if(!mode)return;
    const current=++ticket,source=editor.value,scroll=pane.scrollTop;
    pane.setAttribute('aria-busy','true');
    try{
      const result=await projectRequest('/project/layout','word-layout',{text:source});
      if(current!==ticket||!mode||editor.value!==source)return;
      layout=result.blocks;rendered=source;paragraphStyles=result.styles||{};
      globalThis.manuscriptCitations=result.citationMeta||result.citations||{};
      const counters=[0,0,0,0],levelOf={section:0,subsection:1,subsubsection:2,paragraph:3};
      let equation=0,figure=0,table=0;
      const headings=tex.headingRows(source);
      for(const block of layout){
        const level=levelOf[block.kind];
        if(level!=null){
          const row=headings.find(item=>item.level===block.kind&&item.cmd<=block.start&&item.titleEnd>=block.start)
            ||headings.find(item=>item.level===block.kind&&item.titleStart>=block.start&&item.titleStart<block.end);
          if(block.unnumbered||row?.starred)block.number='';
          else if(row)block.number=row.number;
          else{counters[level]+=1;for(let i=level+1;i<4;i++)counters[i]=0;block.number=counters.slice(0,level+1).join('.');}
        }
        if(block.objectType==='figure')block.objectNumber=++figure;
        if(block.objectType==='table')block.objectNumber=++table;
        if(/^(?:equation|align|flalign|gather|multline)$/.test(block.objectType||'')&&!/\\begin\{[a-z]+\*\}/.test(block.sourceText||''))block.equation=++equation;
      }
      pane.replaceChildren(...layout.map(draw));pane.scrollTop=scroll;
      pane.querySelectorAll('.word-native-object').forEach(node=>{
        node.tabIndex=0;
        if(Number(node.dataset.block)===selectedObject)node.classList.add('selected');
      });
      pane.dispatchEvent(new Event('manuscript-layout-rendered',{bubbles:true}));
    }catch(e){if(current===ticket)hint(e.message);}
    finally{if(current===ticket)pane.setAttribute('aria-busy','false');}
  }
  async function syncNative(close) {
    if(!desktop)return;
    await request('/project/import','import-word',{close,flush:wasOpened()});
    if(close)setLinked(false);
  }
  async function setMode(next,initial=false) {
    if(pending)return false;
    pending=true;
    try{
      if(!initial){
        if(!await save(false))return false;
        await syncNative(wasOpened());
        await window.manuscriptLoad();
      }
      mode=next;
      document.body.classList.toggle('word-mode',mode);
      pane.hidden=!mode;
      pane.spellcheck=false;
      pane.setAttribute('spellcheck','false');
      pane.contentEditable=mode&&canEdit?'true':'false';
      document.getElementById('word-tools').hidden=!mode;
      (mode?word:texLink).setAttribute('aria-current','page');
      (mode?texLink:word).removeAttribute('aria-current');
      document.getElementById('jump').textContent=mode?'Zur Textstelle':'Zur TeX-Stelle';
      switchAddress();
      if(mode)await refresh();else ++ticket;
      return true;
    }catch(e){hint(e.message);return false;}finally{pending=false;}
  }
  texLink.addEventListener('click',e=>{e.preventDefault();setMode(false);});
  word.addEventListener('click',e=>{e.preventDefault();setMode(true);});
  native?.addEventListener('click',async()=>{
    native.disabled=true;
    try{
      if(!await save(false))return;
      const result=await request('/project/word','linked-word',{});
      setLinked(true);hint(result.pane?'In Microsoft Word geöffnet. Die PDF-Vorschau ist rechts angedockt.':'In Microsoft Word geöffnet. Die PDF-Vorschau ist im Editor verfügbar.');
    }catch(e){hint(e.message);}finally{native.disabled=false;}
  });
  editor.addEventListener('input',()=>{
    if(!ownInput&&mode){
      undo.length=0;redo.length=0;
      refresh();
    }
  });
  function pointFor(offset){
    const index=layout.findIndex(block=>block.kind!=='object'&&block.kind!=='label'&&block.start<=offset&&block.end>=offset);
    const row=pane.querySelector('[data-editable-row][data-block="'+index+'"]');
    if(!row)return null;
    if(!readRow(row).length)return [row,row.querySelector(':scope > .item-mark')?1:0];
    let remaining=offset-layout[index].start;
    for(const {node,item} of readRow(row)){
      const [kind,raw,display]=item,format=simpleFormat(item);
      if(remaining<=raw.length){
        if(node.contentEditable==='false'){
          return [row,Array.prototype.indexOf.call(row.childNodes,node)+(remaining?1:0)];
        }
        remaining=format?Math.max(0,remaining-formatPrefix(raw)):displayOffset(raw,display,remaining);
        const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
        let leaf=node.nodeType===Node.TEXT_NODE?node:walker.nextNode();
        while(leaf){
          if(remaining<=leaf.length)return [leaf,remaining];
          remaining-=leaf.length;
          leaf=walker.nextNode();
        }
        return [node,node.childNodes.length];
      }
      remaining-=raw.length;
    }
    return [row,row.childNodes.length];
  }
  function rangeFor(start,end){
    if(!mode)return null;
    const first=pointFor(start),last=pointFor(end);
    if(!first||!last)return null;
    const range=document.createRange();range.setStart(...first);range.setEnd(...last);return range;
  }
  let activeHighlightTimer=0;
  function clearActiveReviewHighlights(){
    if(!globalThis.CSS?.highlights)return;
    for(const t of ['spelling','grammar','style','clarity','consistency']){
      CSS.highlights.delete('manuscript-active-'+t);
    }
  }
  function smoothScrollToUpperMiddle(targetEl, range){
    const scroller=pane.scrollHeight>pane.clientHeight+10?pane:(pane.closest('.source-pane')||pane);
    const rect=range?.getBoundingClientRect?.();
    const fallbackRect=targetEl?.getBoundingClientRect?.();
    const box=(rect&&rect.height>0)?rect:fallbackRect;
    if(box&&scroller&&scroller.scrollHeight>scroller.clientHeight+10){
      const scRect=scroller.getBoundingClientRect();
      const desiredOffset=scroller.clientHeight*0.32;
      const delta=(box.top-scRect.top)-desiredOffset;
      const nextTop=Math.max(0,scroller.scrollTop+delta);
      try{scroller.scrollTo({top:nextTop,behavior:'smooth'});return;}catch{scroller.scrollTop=nextTop;return;}
    }
    targetEl?.scrollIntoView({behavior:'smooth',block:'center'});
  }
  function focusRange(start,end,scroll=true,highlightType=''){
    const range=rangeFor(start,end);
    if(!range)return false;
    pane.focus({preventScroll:true});
    const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
    clearActiveReviewHighlights();
    if(highlightType&&globalThis.CSS?.highlights&&globalThis.Highlight){
      const safeType=['spelling','grammar','style','clarity','consistency'].includes(highlightType)?highlightType:'style';
      CSS.highlights.set('manuscript-active-'+safeType,new Highlight(range.cloneRange()));
      clearTimeout(activeHighlightTimer);
      activeHighlightTimer=setTimeout(()=>clearActiveReviewHighlights(),5500);
    }
    if(scroll)smoothScrollToUpperMiddle(rowOf(range.startContainer),range);
    return true;
  }

  async function stepHistory(backward){
    const from=backward?undo:redo,to=backward?redo:undo;
    const entry=from.at(-1);
    if(!entry||editor.value!==(backward?entry.after:entry.before))return;
    from.pop();to.push(entry);
    ownInput=true;
    try{
      editor.value=backward?entry.before:entry.after;
      editor.dispatchEvent(new Event('input',{bubbles:true}));
    }finally{ownInput=false;}
    await refresh();
    focusRange(entry.start,entry.start,false);
  }
  function queueHistory(backward){
    historyQueue=historyQueue.then(()=>stepHistory(backward)).catch(error=>hint(error.message));
  }
  function beside(range,backward){
    const node=range.startContainer,offset=range.startOffset;
    if(node.nodeType===Node.TEXT_NODE){
      if(backward&&offset===0)return node.parentElement?.previousElementSibling;
      if(!backward&&offset===node.length)return node.parentElement?.nextElementSibling;
      return null;
    }
    const row=rowOf(node);
    if(node===row)return row.childNodes[offset-(backward?1:0)]||null;
    return null;
  }
  function insideNativeEditable(target){
    const el=target?.nodeType===Node.ELEMENT_NODE?target:target?.parentElement;
    return Boolean(el?.closest?.('.word-native-object [contenteditable="true"], .word-native-object input, .word-native-object textarea'));
  }
  pane.addEventListener('keydown',event=>{
    if(!canEdit)return;
    if(insideNativeEditable(event.target))return;
    if(event.key==='Enter'&&event.target.classList?.contains('word-native-object')){
      // Enter on a selected table, figure or formula continues with a new paragraph below it.
      event.preventDefault();
      const block=layout[Number(event.target.dataset.block)];
      if(block)editMarkup({source:rendered},{start:block.end,end:block.end,text:'\n\n\\mbox{}',position:block.end+2});
      return;
    }
    if(event.key==='Backspace'||event.key==='Delete'){
      const selection=getSelection();
      const range=selection?.rangeCount?selection.getRangeAt(0):null;
      const row=range&&rowOf(range.startContainer);
      const block=row&&layout[Number(row.dataset.block)];
      if(!range||!block)return;
      if(!range.collapsed){
        event.preventDefault();
        if(block.kind==='prose')replaceRange(range,['']);
        else{
          const start=caret(range.startContainer,range.startOffset),end=caret(range.endContainer,range.endOffset);
          if(start!=null&&end!=null&&end>start)editMarkup({source:editor.value},{start,end,text:''});
        }
        return;
      }
      if(block.kind==='prose'&&block.runs.length===1&&block.runs[0][1]==='\\mbox{}'){
        event.preventDefault();
        let start=block.start,end=block.end,source=editor.value;
        while(start>0&&/\s/.test(source[start-1]))start--;
        while(end<source.length&&/\s/.test(source[end]))end++;
        editMarkup({source},{start,end,text:'\n\n',position:start});
        return;
      }
      const neighbor=beside(range,event.key==='Backspace');
      if(neighbor?.classList?.contains('word-token')||neighbor?.classList?.contains('word-math')){
        event.preventDefault();
        const token=document.createRange();token.selectNode(neighbor);
        replaceRange(token,['']);
        return;
      }
      const object=neighbor?.closest?.('.word-native-object');
      const objectBlock=object&&layout[Number(object.dataset.block)];
      if(objectBlock){
        event.preventDefault();
        editMarkup({source:editor.value},{start:objectBlock.start,end:objectBlock.end,text:''});
      }
      return;
    }
    const key=event.key.toLowerCase();
    const inlineKeys={b:'textbf',i:'textit',u:'underline'};
    if((event.ctrlKey||event.metaKey)&&!event.altKey&&inlineKeys[key]){
      event.preventDefault();applyStyle(inlineKeys[key]);return;
    }
    if((event.ctrlKey||event.metaKey)&&!event.altKey&&(key==='z'||key==='y')){
      event.preventDefault();
      queueHistory(key==='z'&&!event.shiftKey);
    }
  });
  pane.addEventListener('beforeinput',event=>{
    if(insideNativeEditable(event.target)||insideNativeEditable(getSelection()?.anchorNode))return;
    const type=event.inputType;
    if(type==='historyUndo'||type==='historyRedo'){
      event.preventDefault();queueHistory(type==='historyUndo');return;
    }
    const selection=getSelection();
    const range=selection?.rangeCount?selection.getRangeAt(0):null;
    if(!range)return;
    const first=rowOf(range.startContainer),last=rowOf(range.endContainer);
    inputRow=first;
    inputType=type;
    if(type.startsWith('format')){event.preventDefault();return;}
    if(type==='insertParagraph'||type==='insertLineBreak'){
      event.preventDefault();
      inputRow=null;
      const block=layout[Number(first?.dataset.block)];
      const at=block&&caret(range.startContainer,range.startOffset);
      if(!block)return;
      if(block.kind==='keyword'){
        const cut=at==null?block.end:at;
        const right=editor.value.slice(cut,block.end);
        editMarkup({source:rendered},{start:cut,end:block.end,text:right.trim()?'\n\n'+right:'\n\n\\mbox{}',position:cut+2});
        return;
      }
      if(block.kind==='item'){
        // Enter makes the next item; Enter in an empty item leaves the list.
        const empty=!editor.value.slice(block.start,block.end).trim();
        const change=empty?tex.listExit(editor.value,block.start):tex.listSplit(editor.value,at==null?block.end:at);
        if(change)patchSource(change.text,change.position);
        return;
      }
      if(block.kind==='prose'){
        if(at!=null&&at>=block.end)editMarkup({source:rendered},{start:block.end,end:block.end,text:'\n\n\\mbox{}',position:block.end+2});
        else replaceRange(range,['','']);
        return;
      }
      if(at==null)return;
      const right=editor.value.slice(at,block.end);
      const body=right.trim()?right:'\\mbox{}';
      editMarkup({source:rendered},{start:at,end:block.end+1,text:'}\n\n'+body,position:at+3});
      return;
    }
    if(first!==last||!first){
      event.preventDefault();
      if(first&&last&&(type.startsWith('delete')||type==='insertText'))replaceRange(range,[event.data||'']);
      return;
    }
    if(range.collapsed&&type.startsWith('delete')){
      const rowIndex=Number(first.dataset.block);
      const current=caret(range.startContainer,range.startOffset);
      const block=layout[rowIndex],backward=type.endsWith('Backward');
      const adjacent=layout[rowIndex+(backward?-1:1)];
      if(block.kind==='item'&&backward&&current===block.start){
        event.preventDefault();
        const change=tex.listJoin(editor.value,block.start);
        if(change)patchSource(change.text,change.position);
        return;
      }
      if(current===(backward?block.start:block.end)&&adjacent){
        event.preventDefault();
        if(block.kind==='prose'&&adjacent.kind==='prose'){
          const between=rangeFor(backward?adjacent.end:block.end,backward?block.start:adjacent.start);
          if(between)replaceRange(between,['']);
        }
      }
    }
  });
  pane.addEventListener('input',event=>{
    if(insideNativeEditable(event.target)||insideNativeEditable(getSelection()?.anchorNode))return;
    // The caret decides which row was typed in. A prevented Enter keeps the
    // previous row in inputRow, and using that would drop the next keystroke.
    const row=rowOf(getSelection()?.anchorNode)||inputRow;
    inputRow=null;
    if(row&&pane.contains(row)){
      acceptRow(row);
      const block=layout[Number(row.dataset.block)];
      // "- ", "* ", "-> ", "1. " or "a) " at the start of a paragraph starts a list, as in Word.
      // The rest of the line becomes the first item (so "- Punkt eins" works in one go).
      // Keep the space after the marker; only drop zero-width chars and trailing newlines.
      const typed=block?.kind==='prose'?editor.value.slice(block.start,block.end).replace(/\u200b/g,'').replace(/[\n\r]+$/,''):'';
      const starter=/^(-|--|\*|•|->|-->|→|1[.)]|a[.)])(?: |~)([\s\S]*)$/.exec(typed);
      if(starter){
        const style=/>|→/.test(starter[1])?'arrow':starter[1][0]==='1'?'number':starter[1][0]==='a'?'letter':'bullet';
        const env=style==='number'||style==='letter'?'enumerate':'itemize';
        const body=starter[2].replace(/^\s+/,'');
        const head='\\begin{'+env+'}\n'+(style==='arrow'?'\\item[$\\rightarrow$] ':style==='letter'?'\\item[a)] ':'\\item ')+body;
        editMarkup({source:editor.value},{start:block.start,end:block.end,text:head+'\n\\end{'+env+'}',position:block.start+head.length});
      }
    }
  });
  pane.addEventListener('paste',event=>{
    if(!canEdit)return;
    if(insideNativeEditable(event.target)||insideNativeEditable(getSelection()?.anchorNode)){
      const plain=event.clipboardData?.getData('text/plain');
      if(plain!==undefined){
        event.preventDefault();
        document.execCommand('insertText',false,plain.replace(/\r?\n+/g,' '));
      }
      return;
    }
    const value=event.clipboardData?.getData('text/plain');
    const selection=getSelection();
    if(value===undefined||!selection?.rangeCount)return;
    event.preventDefault();
    const range=selection.getRangeAt(0);
    if(!/[\r\n]/.test(value)&&rowOf(range.startContainer)===rowOf(range.endContainer)){
      document.execCommand('insertText',false,value);
    }else replaceRange(range,value.replace(/\r\n?/g,'\n').split(/\n+/));
  });
  pane.addEventListener('drop',event=>event.preventDefault());
  const borderBar=document.createElement('div');
  borderBar.id='table-borders';borderBar.hidden=true;
  borderBar.setAttribute('role','toolbar');borderBar.setAttribute('aria-label','Tabellenrahmen');
  let borderTable=null, borderCell=null;
  for(const [label,edge] of [['Alle','all'],['Keine','none'],['Außen','outer'],['Oben','t'],['Unten','b'],['Links','l'],['Rechts','r']]){
    const button=document.createElement('button');button.type='button';button.textContent=label;
    button.onclick=()=>{
      if(!borderTable)return;
      const block=layout[Number(borderTable.closest('[data-block]')?.dataset.block)];
      const raw=block?.sourceText||'',look=tex.tablePaint(raw);
      if(!block||!look||look.rows!==borderTable.rows.length){hint('Linien dieser Tabelle bitte über „Tabelle bearbeiten“ ändern.');return;}
      let next;
      if(edge==='all'||edge==='none'||edge==='outer')next=tex.setAllLines(raw,edge);
      else if(borderCell){
        const row=borderCell.parentElement.rowIndex,column=Number(borderCell.dataset.col||borderCell.cellIndex),span=borderCell.colSpan||1;
        next=edge==='t'?tex.setRule(raw,row-1,!look.rules[row]):edge==='b'?tex.setRule(raw,row,!look.rules[row+1])
          :edge==='l'?tex.setBar(raw,column,!look.bars[column]):tex.setBar(raw,column+span,!look.bars[column+span]);
      }
      if(next==null){hint('Senkrechte Linien dieser Tabelle bitte in der LaTeX-Ansicht ändern.');return;}
      if(next!==raw)editMarkup({source:rendered},{start:block.start,end:block.end,text:next});
    };
    borderBar.append(button);
  }
  document.body.append(borderBar);
  pane.addEventListener('pointerdown',event=>{
    // The tools of a table, figure or formula show only while it is selected.
    const object=event.target.closest('.word-native-object');
    pane.querySelectorAll('.word-native-object.selected').forEach(node=>{if(node!==object)node.classList.remove('selected');});
    if(object){object.classList.add('selected');selectedObject=Number(object.dataset.block);}else selectedObject=-1;
    const cell=event.target.closest('td,th');
    borderCell=cell&&pane.contains(cell)?cell:null;
    borderTable=borderCell?borderCell.closest('table'):null;
    borderBar.hidden=!borderTable;
    if(!borderTable)return;
    const rect=borderTable.getBoundingClientRect();
    borderBar.style.left=Math.max(8,rect.left)+'px';
    borderBar.style.top=Math.max(8,rect.top-borderBar.offsetHeight-6)+'px';
  });
  function decorate(issues){
    if(!globalThis.CSS?.highlights||!globalThis.Highlight)return;
    for(const type of ['spelling','grammar','style','clarity','consistency']){
      const ranges=issues.filter(i=>i.type===type).map(i=>rangeFor(i.start,i.end)).filter(Boolean);
      CSS.highlights.set('manuscript-'+type,new Highlight(...ranges));
    }
  }
  async function saveParagraphStyles(styles){
    const source=editor.value;
    const result=await projectRequest('/project/paragraph-styles','word-paragraph-styles',{text:source,styles});
    return editMarkup({source},{start:0,end:source.length,text:result.text});
  }
  function revealOffset(start){
    const index=layout.findIndex(block=>block.start<=start&&start<=block.end);
    const node=index>=0?pane.querySelector('[data-block="'+index+'"]'):null;
    if(node){node.scrollIntoView({block:'center'});return true;}
    return focusRange(start,start);
  }
  document.addEventListener('pointerdown',event=>{
    if(event.target.closest?.('.drawing-rules'))return;
    pane.querySelectorAll('.drawing-rules').forEach(node=>node.classList.remove('drawing-rules'));
  });
  function ensurePackages(src, pkgLines){
    let out=src;
    const docAt=out.indexOf('\\begin{document}');
    if(docAt<0)return out;
    const pre=out.slice(0,docAt);
    const add=[];
    for(const {test,line} of pkgLines){
      if(!test.test(pre))add.push(line);
    }
    if(!add.length)return out;
    return out.slice(0,docAt)+add.join('\n')+'\n'+out.slice(docAt);
  }
  function setParagraphAlign(align){
    const target=currentSelection();
    const block=target&&activeBlock(target);
    if(!block||block.kind!=='prose'){
      hint('Setze den Cursor in einen Absatz, um die Ausrichtung zu ändern.');
      return Promise.resolve(false);
    }
    const source=target.source;
    const envFor={left:'flushleft',center:'center',right:'flushright',justify:''};
    const nextEnv=envFor[align]??'';
    const inner=source.slice(block.start,block.end);
    const start=typeof block.envStart==='number'?block.envStart:block.start;
    const end=typeof block.envEnd==='number'?block.envEnd:block.end;
    const replacement=nextEnv?`\\begin{${nextEnv}}\n${inner}\n\\end{${nextEnv}}`:inner;
    return editMarkup(target,{start,end,text:replacement,position:start+(nextEnv?(`\\begin{${nextEnv}}\n`).length:0)});
  }
  function updateParagraphMeta(patch={}){
    const target=currentSelection();
    const block=target&&activeBlock(target);
    if(!block||block.kind!=='prose'){
      hint('Setze den Cursor in einen Absatz.');
      return Promise.resolve(false);
    }
    const source=target.source;
    const next={
      indent:patch.indent!==undefined?Math.max(0,Math.min(6,Number(patch.indent)||0)):(block.indent||0),
      shading:patch.shading!==undefined?(patch.shading||''):(block.shading||''),
      border:patch.border!==undefined?(patch.border||''):(block.border||''),
      lineSpacing:patch.lineSpacing!==undefined?(Number(patch.lineSpacing)||0):(block.lineSpacing||0),
    };
    const pairs=[];
    if(next.indent>0)pairs.push('indent='+next.indent);
    if(next.shading)pairs.push('bg='+next.shading);
    if(next.border&&next.border!=='none')pairs.push('border='+next.border);
    if(next.lineSpacing&&next.lineSpacing!==1)pairs.push('ls='+next.lineSpacing);
    const metaLine=pairs.length?`% word-p: ${pairs.join(',')}\n`:'';
    const anchor=typeof block.envStart==='number'?block.envStart:block.start;
    if(typeof block.metaStart==='number'&&typeof block.metaEnd==='number'){
      return editMarkup(target,{start:block.metaStart,end:block.metaEnd,text:metaLine,position:block.metaStart+metaLine.length});
    }
    if(!metaLine)return Promise.resolve(false);
    return editMarkup(target,{start:anchor,end:anchor,text:metaLine,position:anchor+metaLine.length});
  }
  function adjustIndent(delta){
    const block=currentSelection()&&activeBlock(currentSelection());
    if(!block||block.kind!=='prose'){hint('Setze den Cursor in einen Absatz.');return Promise.resolve(false);}
    const cur=Number(block.indent||0);
    return updateParagraphMeta({indent:Math.max(0,Math.min(6,cur+delta))});
  }
  function setParagraphShading(hex){return updateParagraphMeta({shading:hex==='none'?'':hex});}
  function setParagraphBorder(style){return updateParagraphMeta({border:style==='none'?'':style});}
  function setLineSpacing(val){return updateParagraphMeta({lineSpacing:Number(val)||1});}
  function transformCase(mode){
    const target=currentSelection();
    if(!target||target.end<=target.start){hint('Markiere zuerst Text im Absatz.');return Promise.resolve(false);}
    const raw=target.source.slice(target.start,target.end);
    let next=raw;
    if(mode==='lower')next=raw.toLowerCase();
    else if(mode==='upper')next=raw.toUpperCase();
    else if(mode==='sentence')next=raw.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu,(_,p,ch)=>p+ch.toUpperCase());
    else if(mode==='title')next=raw.toLowerCase().replace(/(^|[\s\-–(/„"'])(\p{L})/gu,(_,p,ch)=>p+ch.toUpperCase());
    else if(mode==='toggle')next=[...raw].map(c=>c===c.toUpperCase()?c.toLowerCase():c.toUpperCase()).join('');
    return editMarkup(target,{start:target.start,end:target.end,text:next,position:target.start,selectionEnd:target.start+next.length});
  }
  function clearFormatting(){
    const target=currentSelection();
    const block=target&&activeBlock(target);
    if(!block){hint('Setze den Cursor oder markiere Text im Absatz.');return Promise.resolve(false);}
    const start=target.end>target.start?target.start:block.start;
    const end=target.end>target.start?target.end:block.end;
    let slice=target.source.slice(start,end);
    for(let i=0;i<5;i++){
      const prev=slice;
      slice=slice
        .replace(/\\(?:textbf|textit|emph|underline|sout|hl|textsubscript|textsuperscript|textsf|texttt|textrm|textsc)\{([^{}]*)\}/g,'$1')
        .replace(/\\(?:textcolor|colorbox)(?:\[[^\]]*\])?\{[^{}]*\}\{([^{}]*)\}/g,'$1')
        .replace(/\{\\fontsize\{[0-9.]+(?:pt)?\}\{[0-9.]+(?:pt)?\}\\selectfont\s+([^{}]*)\}/g,'$1')
        .replace(/\{\\fontfamily\{[a-z0-9]+\}\\selectfont\s+([^{}]*)\}/g,'$1')
        .replace(/\{\\(?:footnotesize|small|normalsize|large|Large|LARGE|huge|Huge)\s+([^{}]*)\}/g,'$1');
      if(slice===prev)break;
    }
    if(slice!==target.source.slice(start,end)){
      return editMarkup(target,{start,end,text:slice,position:start,selectionEnd:start+slice.length});
    }
    if(block.kind==='prose'&&(block.alignEnv||block.metaStart!=null)){
      const s=typeof block.metaStart==='number'?block.metaStart:(typeof block.envStart==='number'?block.envStart:block.start);
      const e=typeof block.envEnd==='number'?block.envEnd:block.end;
      const body=target.source.slice(block.start,block.end);
      return editMarkup(target,{start:s,end:e,text:body,position:s});
    }
    return Promise.resolve(false);
  }
  function sortSelection(ascending=true){
    const target=currentSelection();
    if(!target){hint('Markiere Absätze oder setze den Cursor in eine Liste zum Sortieren.');return Promise.resolve(false);}
    const block=activeBlock(target);
    const src=target.source;
    if(block?.kind==='item'){
      const list=tex.listAt(src,block.start);
      if(list&&list.marks.length>1){
        const lines=[];
        for(let i=0;i<list.marks.length;i++){
          const s=list.marks[i].itemStart;
          const e=i+1<list.marks.length?list.marks[i+1].itemStart:list.end;
          lines.push(src.slice(s,e).trim());
        }
        const sorted=lines.slice().sort((a,b)=>a.localeCompare(b,'de',{sensitivity:'base'})*(ascending?1:-1));
        const body=sorted.join('\n')+'\n';
        return editMarkup(target,{start:list.marks[0].itemStart,end:list.end,text:body,position:list.marks[0].itemStart});
      }
    }
    if(target.end>target.start){
      const chunk=src.slice(target.start,target.end);
      const sep=chunk.includes('\n\n')?'\n\n':'\n';
      const parts=chunk.split(sep).map(s=>s.trim()).filter(Boolean);
      if(parts.length>1){
        parts.sort((a,b)=>a.localeCompare(b,'de',{sensitivity:'base'})*(ascending?1:-1));
        const joined=parts.join(sep);
        return editMarkup(target,{start:target.start,end:target.end,text:joined,position:target.start,selectionEnd:target.start+joined.length});
      }
    }
    hint('Markiere mehrere Absätze oder klicke in eine Liste mit mindestens 2 Einträgen.');
    return Promise.resolve(false);
  }
  function insertLink(url,label=''){
    const target=currentSelection();
    if(!target){hint('Setze den Cursor an die gewünschte Stelle.');return Promise.resolve(false);}
    const cleanUrl=String(url||'').trim().replace(/[{}]/g,'');
    if(!cleanUrl)return Promise.resolve(false);
    const selected=target.end>target.start?target.source.slice(target.start,target.end):'';
    const text=String(label||selected||cleanUrl).trim();
    const cmd=`\\href{${cleanUrl}}{${escapeText(text)}}`;
    const next=ensurePackages(
      target.source.slice(0,target.start)+cmd+target.source.slice(target.end),
      [{test:/\\usepackage(?:\[[^\]]*\])?\{[^}]*hyperref/,line:'\\usepackage{hyperref}'}]
    );
    return patchSource(next,target.start+cmd.length);
  }
  function insertBookmark(name){
    const target=currentSelection();
    if(!target){hint('Setze den Cursor an die gewünschte Stelle.');return Promise.resolve(false);}
    const clean=String(name||'').trim().toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-|-$/g,'');
    if(!clean)return Promise.resolve(false);
    const key=clean.includes(':')?clean:`bm:${clean}`;
    const cmd=`\\label{${key}}`;
    return editMarkup(target,{start:target.end,end:target.end,text:cmd,position:target.end+cmd.length});
  }
  function setHeaderFooter({header,footer,pageNum}={}){
    let src=editor.value;
    const docAt=src.indexOf('\\begin{document}');
    if(docAt<0)return Promise.resolve(false);
    let pre=src.slice(0,docAt);
    const body=src.slice(docAt);
    const hasCustom=header!==undefined||footer!==undefined||pageNum!==undefined;
    if(!hasCustom)return Promise.resolve(false);
    if(header!==undefined){
      pre=pre.replace(/\\fancyhead(?:\[[^\]]*\])?\{[^{}]*\}\r?\n?/g,'');
      if(header.trim()){
        if(!/\\usepackage(?:\[[^\]]*\])?\{[^}]*fancyhdr/.test(pre))pre+='\\usepackage{fancyhdr}\n';
        if(!/\\pagestyle\{fancy\}/.test(pre))pre+='\\pagestyle{fancy}\n';
        pre+=`\\fancyhead[L]{${escapeText(header.trim())}}\n`;
      }
    }
    if(footer!==undefined){
      pre=pre.replace(/\\fancyfoot(?:\[[^\]]*\])?\{[^{}]*\}\r?\n?/g,'');
      if(footer.trim()){
        if(!/\\usepackage(?:\[[^\]]*\])?\{[^}]*fancyhdr/.test(pre))pre+='\\usepackage{fancyhdr}\n';
        if(!/\\pagestyle\{fancy\}/.test(pre))pre+='\\pagestyle{fancy}\n';
        pre+=`\\fancyfoot[L]{${escapeText(footer.trim())}}\n`;
      }
    }
    if(pageNum!==undefined){
      pre=pre.replace(/^%\s*manuscript-pagenum:.*\r?\n?/gm,'');
      pre=pre.replace(/\\pagestyle\{empty\}\r?\n?/g,'');
      if(pageNum==='none'){
        pre+='% manuscript-pagenum: none\n\\pagestyle{empty}\n';
      }else if(pageNum){
        pre+=`% manuscript-pagenum: ${pageNum}\n`;
      }
    }
    return patchSource(pre+body);
  }
  function captureFormat(){
    const target=currentSelection();
    const block=target&&activeBlock(target);
    if(!block)return null;
    const styles=[];
    let at=block.start;
    for(const run of block.runs||[]){
      const last=at+run[1].length;
      if(target.start>=at&&target.start<=last){
        const fmt=simpleFormat(run);
        if(fmt)styles.push(fmt[1]);
        break;
      }
      at=last;
    }
    return {
      styles,
      align:block.align||'justify',
      indent:block.indent||0,
      shading:block.shading||'',
      border:block.border||'',
      lineSpacing:block.lineSpacing||0,
    };
  }
  async function applyCapturedFormat(fmt){
    if(!fmt)return false;
    const target=currentSelection();
    if(!target)return false;
    if(target.end>target.start&&fmt.styles?.length){
      for(const st of fmt.styles)await applyStyle(st);
    }
    if(fmt.align)await setParagraphAlign(fmt.align);
    if(fmt.indent||fmt.shading||fmt.border||fmt.lineSpacing){
      await updateParagraphMeta({indent:fmt.indent,shading:fmt.shading,border:fmt.border,lineSpacing:fmt.lineSpacing});
    }
    return true;
  }
  return {setMode,refresh,syncNative,wasOpened,focusRange,revealOffset,rangeFor,offsetAt:caret,decorate,
    currentSelection,editMarkup,applyStyle,applyBlockStyle,insertStructure,saveParagraphStyles,
    setParagraphAlign,adjustIndent,setParagraphShading,setParagraphBorder,setLineSpacing,
    transformCase,clearFormatting,sortSelection,insertLink,insertBookmark,setHeaderFooter,
    captureFormat,applyCapturedFormat,
    get paragraphStyles(){return paragraphStyles;},get active(){return mode;},
    currentBlock(){const target=currentSelection();return target&&activeBlock(target);},
    patchSource,restyleList,undo:()=>queueHistory(true),redo:()=>queueHistory(false),
    get canUndo(){return undo.length>0;},get canRedo(){return redo.length>0;},get layout(){return layout;},
    renderTex};
}
