export function citationContext(value, caret) {
  const left=value.slice(0,caret), right=value.slice(caret);
  const line=left.slice(left.lastIndexOf('\n')+1);
  if (/(?:^|[^\\])(?:\\\\)*%/.test(line)) return null;
  const cite=/\\(?:[Cc]ite[a-zA-Z]*|(?:auto|foot|paren|text|super)cite)\*?(?:\[[^\]{}]*\])*\{([^{}\\]*)$/.exec(left);
  if (cite) {
    const token=cite[1].split(',').at(-1).trimStart();
    if (token.length>160 || /[\r\n]/.test(token)) return null;
    return {type:'citation',prefix:token,start:caret-token.length,
      end:caret+(/^[\p{L}\p{N}_.:+-]*/u.exec(right)[0].length),at:false};
  }
  const mention=/(?:^|[\s(])@([\p{L}\p{N}_.:+-]{1,160})$/u.exec(line);
  if(!mention) return null;
  return {type:'citation',prefix:mention[1],start:caret-mention[1].length-1,
    end:caret+/^[\p{L}\p{N}_-]*/u.exec(right)[0].length,at:true};
}

export function citationEdit(source, context, key, caret) {
  if (!context || context.at) return {start:context?.start??caret,end:context?.end??caret,text:'\\cite{'+key+'}'};
  const rest=source.slice(context.end), closing=/^[ \t]*}/.exec(rest);
  // Consume and reinsert an existing closing brace so the caret ends in prose.
  return {start:context.start,end:context.end+(closing?.[0].length||0),
    text:key+(closing?.[0]??(/^\s*,/.test(rest)?'':'}'))};
}

export async function citationKey(paper,request) {
  return paper.bibkey || (await request('/zotero/cite','add-zotero-citation',
    {key:paper.key, library:paper.library})).key;
}

export function citationLabel(paper) {
  return [paper.creator,paper.date,paper.source].filter(Boolean).join(' · ');
}
